/**
 * @jest-environment node
 *
 * Integration tests for Trash operations
 */

import { describe, it, expect, beforeAll, beforeEach } from '@jest/globals';
import { getEnvConfig, ensureWorkspace, AuthHelper, APIService, initAPIService } from './setup';
import { v4 as uuidv4 } from 'uuid';

async function createFixturePage(workspaceId: string, parentViewId: string, name: string) {
    const response = await APIService.getAxiosInstance()?.post(`/api/workspace/${workspaceId}/page-view`, {
        parent_view_id: parentViewId,
        layout: 0,
        name,
    });
    const body = response?.data as { code: number; data?: { view_id: string } } | undefined;

    if (!body || body.code !== 0 || !body.data) throw new Error(`Creating fixture page failed: ${JSON.stringify(body)}`);
    return body.data;
}

describe('HTTP API - Trash Operations', () => {
    let testWorkspaceId: string;
    let testAccessToken: string;
    let authHelper: AuthHelper;
    let mockToken: any;

    beforeAll(async () => {
        const envConfig = getEnvConfig();
        authHelper = new AuthHelper(envConfig.gotrueURL);

        initAPIService({
            baseURL: envConfig.baseURL,
            gotrueURL: envConfig.gotrueURL,
            wsURL: envConfig.wsURL,
        });

        const testEmail = `test-${uuidv4()}@appflowy.io`;

        try {
            const authResult = await authHelper.signInUser(testEmail);
            testAccessToken = authResult.accessToken;

            const expiresAt = Math.floor(Date.now() / 1000) + 3600;
            mockToken = {
                access_token: testAccessToken,
                refresh_token: authResult.refreshToken,
                expires_at: expiresAt,
                user: authResult.user,
            };

            testWorkspaceId = await ensureWorkspace(mockToken);
        } catch (error: any) {
            throw new Error(`Failed to authenticate test user: ${error.message}`);
        }
    }, 60000);

    beforeEach(() => {
        const { getTokenParsed } = require('@/application/session/token');
        getTokenParsed.mockReturnValue(mockToken);
    });

    describe('Trash Management', () => {
        it('should get trash views', async () => {
            if (!testWorkspaceId) { throw new Error('testWorkspaceId is not available'); }
            const { outline } = await APIService.getAppOutline(testWorkspaceId);
            const { view_id: pageId } = await createFixturePage(testWorkspaceId, outline[0].view_id, `Trash fixture ${uuidv4().slice(0, 8)}`);
            await APIService.moveToTrash(testWorkspaceId, pageId);
            const result = await APIService.getAppTrash(testWorkspaceId);

            expect(result.some((view) => view.view_id === pageId)).toBe(true);
        }, 30000);

        it('should delete all trash', async () => {
            if (!testWorkspaceId) { throw new Error('testWorkspaceId is not available'); }
            const views = await APIService.getAppTrash(testWorkspaceId);
            const viewId = views[0]?.view_id;

            await expect(APIService.deleteTrash(testWorkspaceId)).resolves.toBeUndefined();
            if (viewId) await expect(APIService.getView(testWorkspaceId, viewId)).rejects.toMatchObject({ code: 404 });
        }, 30000);

        it('should restore all pages from trash', async () => {
            if (!testWorkspaceId) { throw new Error('testWorkspaceId is not available'); }
            const { outline } = await APIService.getAppOutline(testWorkspaceId);
            const { view_id: pageId } = await createFixturePage(testWorkspaceId, outline[0].view_id, `Restore fixture ${uuidv4().slice(0, 8)}`);
            await APIService.moveToTrash(testWorkspaceId, pageId);

            await expect(APIService.restorePage(testWorkspaceId)).resolves.toBeUndefined();
            await expect(APIService.getView(testWorkspaceId, pageId)).resolves.toMatchObject({ view_id: pageId });
        }, 30000);
    });
});
