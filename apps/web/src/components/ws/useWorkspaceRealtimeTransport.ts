import { useCallback, useEffect, useMemo, useState } from 'react';
import { applyUpdateV2, Doc, encodeStateAsUpdate } from 'yjs';

import { RealtimeBackpressureError } from '@/application/realtime/send-window';
import { enqueueOutboxUpdate, startDrainObject } from '@/application/sync-outbox';
import { Types } from '@/application/types';
import type { messages } from '@/proto/messages';
import { Log } from '@/utils/log';

import { useAppflowyWebSocket, type AppflowyWebSocketType } from './useAppflowyWebSocket';
import { useBroadcastChannel, type BroadcastChannelType } from './useBroadcastChannel';
import { useWorkspaceWebSocketLeader } from './useWorkspaceWebSocketLeader';

const WS_READY_STATE_CONNECTING = 0;

function toOutboxUpdate(payload: Uint8Array, flags: number): Uint8Array {
  if (flags === 0) return payload;
  const doc = new Doc({ gc: false });

  try {
    applyUpdateV2(doc, payload);
    return encodeStateAsUpdate(doc);
  } finally {
    doc.destroy();
  }
}

interface WorkspaceRealtimeTransportOptions {
  workspaceId: string;
  clientId: number;
  deviceId: string;
  supportsUpdateAck?: boolean;
}

export interface WorkspaceRealtimeTransport {
  webSocket: AppflowyWebSocketType;
  broadcastChannel: BroadcastChannelType;
  canSendToServer: boolean;
  sendBestEffort: (message: messages.IMessage) => void;
}

interface RemoteTransportState {
  workspaceId: string;
  readyState: number;
}

/**
 * Owns the workspace's complete cross-tab realtime transport policy.
 *
 * With Web Locks support, one tab owns the WebSocket and relays protocol
 * traffic for its followers over BroadcastChannel. Without Web Locks, each
 * tab keeps its own socket so realtime sync remains available.
 */
export function useWorkspaceRealtimeTransport({
  workspaceId,
  clientId,
  deviceId,
  supportsUpdateAck,
}: WorkspaceRealtimeTransportOptions): WorkspaceRealtimeTransport {
  const leadership = useWorkspaceWebSocketLeader(workspaceId);
  const broadcastChannel = useBroadcastChannel(`workspace:${workspaceId}`);
  const localWebSocket = useAppflowyWebSocket({
    workspaceId,
    clientId,
    deviceId,
    connect: leadership.isLeader,
    supportsUpdateAck,
    // The elected owner may be hidden while serving visible follower tabs.
    reconnectWhenHidden: leadership.isCoordinated,
  });

  const isCoordinatedLeader = leadership.isCoordinated && leadership.isLeader;
  const canSendToServer = !leadership.isCoordinated || leadership.isLeader;
  const sendWebSocketMessage = localWebSocket.sendMessage;
  const lastWebSocketMessage = localWebSocket.lastMessage;
  const localReadyState = localWebSocket.readyState;
  const localReconnect = localWebSocket.reconnect;
  const recoverConnection = localWebSocket.recoverConnection ?? localReconnect;
  const postBroadcastMessage = broadcastChannel.postMessage;
  const postServerManifest = broadcastChannel.postServerManifest;
  const subscribeProtocolMessages = broadcastChannel.subscribeProtocolMessages;
  const subscribeOutboxReady = broadcastChannel.subscribeOutboxReady;
  const postTransportSignal = broadcastChannel.postTransportSignal;
  const subscribeTransportSignals = broadcastChannel.subscribeTransportSignals;
  const [remoteTransportState, setRemoteTransportState] = useState<RemoteTransportState | null>(null);

  useEffect(() => {
    if (!leadership.isCoordinated) return;

    return subscribeTransportSignals((signal) => {
      if (signal.workspaceId !== workspaceId) return;

      if (signal.type === 'transport-status') {
        if (!isCoordinatedLeader) {
          setRemoteTransportState((current) => {
            if (current?.workspaceId === workspaceId && current.readyState === signal.readyState) {
              return current;
            }

            return { workspaceId, readyState: signal.readyState };
          });
        }

        return;
      }

      if (!isCoordinatedLeader) return;

      if (signal.type === 'transport-status-request') {
        postTransportSignal({
          type: 'transport-status',
          workspaceId,
          readyState: localReadyState,
        });
        return;
      }

      localReconnect();
    });
  }, [
    leadership.isCoordinated,
    isCoordinatedLeader,
    localReadyState,
    localReconnect,
    postTransportSignal,
    subscribeTransportSignals,
    workspaceId,
  ]);

  // Publish every leader state transition and answer late-joining followers'
  // status requests so a socketless tab never has to infer transport health
  // from react-use-websocket's local UNINSTANTIATED state.
  useEffect(() => {
    if (!isCoordinatedLeader) return;

    postTransportSignal({
      type: 'transport-status',
      workspaceId,
      readyState: localReadyState,
    });
  }, [isCoordinatedLeader, localReadyState, postTransportSignal, workspaceId]);

  useEffect(() => {
    if (!leadership.isCoordinated || leadership.isLeader) return;

    postTransportSignal({
      type: 'transport-status-request',
      workspaceId,
    });
  }, [leadership.isCoordinated, leadership.isLeader, postTransportSignal, workspaceId]);

  const requestLeaderReconnect = useCallback(() => {
    postTransportSignal({
      type: 'transport-reconnect-request',
      workspaceId,
    });
  }, [postTransportSignal, workspaceId]);

  const transportReadyState = canSendToServer
    ? localReadyState
    : remoteTransportState?.workspaceId === workspaceId
      ? remoteTransportState.readyState
      : WS_READY_STATE_CONNECTING;

  const webSocket = useMemo<AppflowyWebSocketType>(() => {
    if (canSendToServer) return localWebSocket;

    return {
      ...localWebSocket,
      // Followers consume server messages from BroadcastChannel only. Clearing
      // the local value also prevents a previous workspace's final socket
      // message from leaking through during a leadership/workspace transition.
      lastMessage: null,
      readyState: transportReadyState,
      reconnectAttempt: 0,
      reconnect: requestLeaderReconnect,
    };
  }, [canSendToServer, localWebSocket, requestLeaderReconnect, transportReadyState]);

  const sendBestEffort = useCallback(
    (message: messages.IMessage) => {
      if (canSendToServer) {
        try {
          sendWebSocketMessage(message, true);
        } catch (error) {
          if (!(error instanceof RealtimeBackpressureError)) throw error;
          // IndexedDB failed for this best-effort send. Reconnect so live
          // documents can recover through their permission-checked manifests.
          recoverConnection();
        }
      } else {
        // A coordinated follower has no socket. Raw protocol traffic is picked
        // up by the leader's subscription above and forwarded to the server.
        postBroadcastMessage(message);
      }
    },
    [canSendToServer, recoverConnection, postBroadcastMessage, sendWebSocketMessage]
  );

  // Followers send ephemeral sync and awareness traffic through the leader.
  // keep=true preserves messages emitted while its socket is still connecting.
  useEffect(() => {
    if (!isCoordinatedLeader) return;

    return subscribeProtocolMessages((message) => {
      try {
        sendWebSocketMessage(message, true);
      } catch (error) {
        if (!(error instanceof RealtimeBackpressureError)) throw error;
        const collab = message.collabMessage;
        const update = collab?.update;

        if (collab?.objectId && Number.isInteger(collab.collabType) &&
            collab.collabType! >= Types.Document && collab.collabType! <= Types.DatabaseRow &&
            update?.payload?.length && (update.flags === 0 || update.flags === 1)) {
          try {
            const payload = toOutboxUpdate(update.payload, update.flags);
            // Legacy binary broadcasts have no durable-message marker. Put
            // refused updates in the same session-scoped, restore-gated outbox.
            void enqueueOutboxUpdate({
              objectId: collab.objectId,
              collabType: collab.collabType as Types,
              version: update.version ?? null,
              databaseRestoreId: update.databaseRestoreId ?? undefined,
              payload,
              beforeStateVector: update.beforeStateVector ?? undefined,
            }, { broadcast: false }).catch((failure) => {
              Log.warn('[realtime] Could not retain a relayed update', failure);
              recoverConnection();
            });
            return;
          } catch (failure) {
            Log.warn('[realtime] Could not decode a relayed update', failure);
          }
        }

        // A message that cannot be queued is recovered by the next manifest
        // exchange instead of throwing out of the BroadcastChannel handler.
        recoverConnection();
      }
    });
  }, [isCoordinatedLeader, recoverConnection, sendWebSocketMessage, subscribeProtocolMessages]);

  // Durable rows are announced only after IndexedDB commits. The leader can
  // then read the shared row and drain it through the sole workspace socket.
  useEffect(() => {
    if (!isCoordinatedLeader) return;

    return subscribeOutboxReady((signalWorkspaceId, objectId) => {
      if (signalWorkspaceId === workspaceId) {
        startDrainObject(objectId);
      }
    });
  }, [isCoordinatedLeader, subscribeOutboxReady, workspaceId]);

  // BroadcastChannel does not echo to its sender, so the leader processes the
  // WebSocket copy once while followers receive the relayed server message.
  useEffect(() => {
    if (!isCoordinatedLeader || !lastWebSocketMessage) return;

    postBroadcastMessage(lastWebSocketMessage);
    if (lastWebSocketMessage.collabMessage?.syncRequest) {
      postServerManifest?.(lastWebSocketMessage.collabMessage);
    }
  }, [isCoordinatedLeader, lastWebSocketMessage, postBroadcastMessage, postServerManifest]);

  return { webSocket, broadcastChannel, canSendToServer, sendBestEffort };
}
