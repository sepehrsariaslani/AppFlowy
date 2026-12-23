import { act, renderHook } from '@testing-library/react';
import { applyUpdate, Doc, encodeStateAsUpdateV2 } from 'yjs';

import { RealtimeBackpressureError } from '@/application/realtime/send-window';
import { enqueueOutboxUpdate, startDrainObject } from '@/application/sync-outbox';
import { Types } from '@/application/types';
import type { messages } from '@/proto/messages';

import { useAppflowyWebSocket, type AppflowyWebSocketType } from '../useAppflowyWebSocket';
import {
  useBroadcastChannel,
  type BroadcastChannelType,
  type WorkspaceTransportSignal,
} from '../useBroadcastChannel';
import { useWorkspaceRealtimeTransport } from '../useWorkspaceRealtimeTransport';
import { useWorkspaceWebSocketLeader } from '../useWorkspaceWebSocketLeader';

jest.mock('@/application/sync-outbox', () => ({
  enqueueOutboxUpdate: jest.fn(async () => true),
  startDrainObject: jest.fn(),
}));

jest.mock('../useAppflowyWebSocket', () => ({
  useAppflowyWebSocket: jest.fn(),
}));

jest.mock('../useBroadcastChannel', () => ({
  useBroadcastChannel: jest.fn(),
}));

jest.mock('../useWorkspaceWebSocketLeader', () => ({
  useWorkspaceWebSocketLeader: jest.fn(),
}));

const mockUseAppflowyWebSocket = useAppflowyWebSocket as jest.Mock;
const mockUseBroadcastChannel = useBroadcastChannel as jest.Mock;
const mockUseWorkspaceWebSocketLeader = useWorkspaceWebSocketLeader as jest.Mock;
const mockStartDrainObject = startDrainObject as jest.Mock;

const sendWebSocketMessage = jest.fn();
const reconnect = jest.fn();
const postMessage = jest.fn();
const postServerManifest = jest.fn();
const postDurableMessage = jest.fn();
const subscribeProtocolMessages = jest.fn();
const postOutboxReady = jest.fn();
const subscribeOutboxReady = jest.fn();
const postTransportSignal = jest.fn();
const subscribeTransportSignals = jest.fn();

const createWebSocket = (lastMessage: messages.Message | null, readyState = WebSocket.OPEN): AppflowyWebSocketType => ({
  lastMessage,
  sendMessage: sendWebSocketMessage,
  readyState,
  options: { workspaceId: 'workspace-1' },
  reconnectAttempt: 0,
  reconnect,
});

const broadcastChannel: BroadcastChannelType = {
  lastBroadcastMessage: null,
  postMessage,
  postServerManifest,
  postDurableMessage,
  subscribeProtocolMessages,
  postOutboxReady,
  subscribeOutboxReady,
  postTransportSignal,
  subscribeTransportSignals,
};

const renderTransport = () =>
  renderHook(() =>
    useWorkspaceRealtimeTransport({
      workspaceId: 'workspace-1',
      clientId: 7,
      deviceId: 'device-1',
    })
  );

describe('useWorkspaceRealtimeTransport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    subscribeProtocolMessages.mockReturnValue(jest.fn());
    subscribeOutboxReady.mockReturnValue(jest.fn());
    subscribeTransportSignals.mockReturnValue(jest.fn());
    mockUseBroadcastChannel.mockReturnValue(broadcastChannel);
    mockUseAppflowyWebSocket.mockReturnValue(createWebSocket(null));
  });

  it('routes follower traffic and server messages through the coordinated leader', () => {
    const serverMessage = { notification: { folderChanged: {} } } as messages.Message;
    const followerMessage = { collabMessage: { objectId: 'object-1' } } as messages.Message;
    const unsubscribeProtocol = jest.fn();
    const unsubscribeOutbox = jest.fn();
    const unsubscribeTransport = jest.fn();
    let forwardProtocolMessage: ((message: messages.Message) => void) | undefined;
    let notifyOutboxReady: ((workspaceId: string, objectId: string) => void) | undefined;
    let handleTransportSignal: ((signal: WorkspaceTransportSignal) => void) | undefined;

    mockUseWorkspaceWebSocketLeader.mockReturnValue({ isLeader: true, isCoordinated: true });
    mockUseAppflowyWebSocket.mockReturnValue(createWebSocket(serverMessage));
    subscribeProtocolMessages.mockImplementation((listener) => {
      forwardProtocolMessage = listener;
      return unsubscribeProtocol;
    });
    subscribeOutboxReady.mockImplementation((listener) => {
      notifyOutboxReady = listener;
      return unsubscribeOutbox;
    });
    subscribeTransportSignals.mockImplementation((listener) => {
      handleTransportSignal = listener;
      return unsubscribeTransport;
    });

    const { result, unmount } = renderTransport();

    expect(mockUseAppflowyWebSocket).toHaveBeenCalledWith({
      workspaceId: 'workspace-1',
      clientId: 7,
      deviceId: 'device-1',
      connect: true,
      reconnectWhenHidden: true,
    });
    expect(result.current.canSendToServer).toBe(true);
    expect(postMessage).toHaveBeenCalledWith(serverMessage);
    expect(postTransportSignal).toHaveBeenCalledWith({
      type: 'transport-status',
      workspaceId: 'workspace-1',
      readyState: WebSocket.OPEN,
    });

    act(() => {
      result.current.sendBestEffort(followerMessage);
      forwardProtocolMessage?.(followerMessage);
      notifyOutboxReady?.('other-workspace', 'ignored-object');
      notifyOutboxReady?.('workspace-1', 'object-1');
      handleTransportSignal?.({ type: 'transport-status-request', workspaceId: 'workspace-1' });
      handleTransportSignal?.({ type: 'transport-reconnect-request', workspaceId: 'workspace-1' });
    });

    expect(sendWebSocketMessage).toHaveBeenCalledTimes(2);
    expect(sendWebSocketMessage).toHaveBeenNthCalledWith(1, followerMessage, true);
    expect(sendWebSocketMessage).toHaveBeenNthCalledWith(2, followerMessage, true);
    expect(mockStartDrainObject).toHaveBeenCalledTimes(1);
    expect(mockStartDrainObject).toHaveBeenCalledWith('object-1');
    expect(postTransportSignal).toHaveBeenLastCalledWith({
      type: 'transport-status',
      workspaceId: 'workspace-1',
      readyState: WebSocket.OPEN,
    });
    expect(reconnect).toHaveBeenCalledTimes(1);

    unmount();
    expect(unsubscribeProtocol).toHaveBeenCalledTimes(1);
    expect(unsubscribeOutbox).toHaveBeenCalledTimes(1);
    expect(unsubscribeTransport).toHaveBeenCalledTimes(1);
  });

  it('relays server manifest coverage alongside the legacy binary message', () => {
    const serverMessage = { collabMessage: { objectId: 'row-1', syncRequest: { stateVector: Uint8Array.of(0) } } } as messages.Message;

    mockUseWorkspaceWebSocketLeader.mockReturnValue({ isLeader: true, isCoordinated: true });
    mockUseAppflowyWebSocket.mockReturnValue(createWebSocket(serverMessage));
    renderTransport();
    expect(postMessage).toHaveBeenCalledWith(serverMessage);
    expect(postServerManifest).toHaveBeenCalledWith(serverMessage.collabMessage);
  });

  it('retains a refused binary update in the scoped outbox without throwing in the broadcast handler', () => {
    let forward: ((message: messages.Message) => void) | undefined;
    mockUseWorkspaceWebSocketLeader.mockReturnValue({ isLeader: true, isCoordinated: true });
    subscribeProtocolMessages.mockImplementation((listener) => {
      forward = listener;
      return jest.fn();
    });
    const { unmount } = renderTransport();
    const payload = Uint8Array.of(1, 2, 3);
    const vector = Uint8Array.of(4, 5);
    const message = { collabMessage: { objectId: 'row-1', collabType: Types.DatabaseRow,
      update: { flags: 0, payload, version: 'v1', databaseRestoreId: 'restore-1', beforeStateVector: vector } } } as messages.Message;

    sendWebSocketMessage.mockImplementationOnce(() => { throw new RealtimeBackpressureError(); });
    expect(() => forward?.(message)).not.toThrow();
    expect(enqueueOutboxUpdate).toHaveBeenCalledWith({
      objectId: 'row-1', collabType: Types.DatabaseRow, payload, version: 'v1',
      databaseRestoreId: 'restore-1', beforeStateVector: vector,
    }, { broadcast: false });
    unmount();
  });

  it('recovers a refused best-effort update through reconnect without throwing', () => {
    mockUseWorkspaceWebSocketLeader.mockReturnValue({ isLeader: true, isCoordinated: false });
    const { result } = renderTransport();
    sendWebSocketMessage.mockImplementationOnce(() => { throw new RealtimeBackpressureError(); });
    expect(() => result.current.sendBestEffort({})).not.toThrow();
    expect(reconnect).toHaveBeenCalledTimes(1);
  });

  it('converts a refused legacy v2 update to the outbox format', () => {
    let forward: ((message: messages.Message) => void) | undefined;
    mockUseWorkspaceWebSocketLeader.mockReturnValue({ isLeader: true, isCoordinated: true });
    subscribeProtocolMessages.mockImplementation((listener) => {
      forward = listener;
      return jest.fn();
    });
    const { unmount } = renderTransport();
    const source = new Doc();
    const restored = new Doc();

    source.getText('text').insert(0, 'hello');
    const message = { collabMessage: { objectId: 'doc-1', collabType: Types.Document,
      update: { flags: 1, payload: encodeStateAsUpdateV2(source) } } } as messages.Message;

    sendWebSocketMessage.mockImplementationOnce(() => { throw new RealtimeBackpressureError(); });
    forward?.(message);
    const record = jest.mocked(enqueueOutboxUpdate).mock.calls[0][0];

    applyUpdate(restored, record.payload);
    expect(restored.getText('text').toString()).toBe('hello');
    source.destroy(); restored.destroy(); unmount();
  });

  it('uses the leader status and reconnect control path for a coordinated follower', () => {
    const serverMessage = { notification: { folderChanged: {} } } as messages.Message;
    let handleTransportSignal: ((signal: WorkspaceTransportSignal) => void) | undefined;

    mockUseWorkspaceWebSocketLeader.mockReturnValue({ isLeader: false, isCoordinated: true });
    mockUseAppflowyWebSocket.mockReturnValue(createWebSocket(serverMessage, -1));
    subscribeTransportSignals.mockImplementation((listener) => {
      handleTransportSignal = listener;
      return jest.fn();
    });

    const { result } = renderTransport();

    expect(mockUseAppflowyWebSocket).toHaveBeenCalledWith(
      expect.objectContaining({ connect: false, reconnectWhenHidden: true })
    );
    expect(result.current.canSendToServer).toBe(false);
    expect(result.current.webSocket.lastMessage).toBeNull();
    expect(result.current.webSocket.readyState).toBe(WebSocket.CONNECTING);
    expect(subscribeProtocolMessages).not.toHaveBeenCalled();
    expect(subscribeOutboxReady).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
    expect(postTransportSignal).toHaveBeenCalledWith({
      type: 'transport-status-request',
      workspaceId: 'workspace-1',
    });

    act(() => {
      handleTransportSignal?.({
        type: 'transport-status',
        workspaceId: 'workspace-1',
        readyState: WebSocket.OPEN,
      });
    });

    expect(result.current.webSocket.readyState).toBe(WebSocket.OPEN);

    const followerMessage = { collabMessage: { objectId: 'object-1' } } as messages.Message;

    act(() => {
      result.current.sendBestEffort(followerMessage);
      result.current.webSocket.reconnect();
    });

    expect(postMessage).toHaveBeenCalledWith(followerMessage);
    expect(postTransportSignal).toHaveBeenCalledWith({
      type: 'transport-reconnect-request',
      workspaceId: 'workspace-1',
    });
    expect(sendWebSocketMessage).not.toHaveBeenCalled();
    expect(reconnect).not.toHaveBeenCalled();
  });

  it('uses an independent socket when browser lock coordination is unavailable', () => {
    mockUseWorkspaceWebSocketLeader.mockReturnValue({ isLeader: true, isCoordinated: false });

    const { result } = renderTransport();

    expect(mockUseAppflowyWebSocket).toHaveBeenCalledWith(
      expect.objectContaining({ connect: true, reconnectWhenHidden: false })
    );
    expect(result.current.canSendToServer).toBe(true);
    expect(subscribeProtocolMessages).not.toHaveBeenCalled();
    expect(subscribeOutboxReady).not.toHaveBeenCalled();
    expect(subscribeTransportSignals).not.toHaveBeenCalled();
    expect(postTransportSignal).not.toHaveBeenCalled();
  });
});
