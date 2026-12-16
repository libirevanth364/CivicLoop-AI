import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import express from 'express';
import {
  createAuthMiddleware,
  requireRole,
} from '../src/serverAuth';

type TestToken = {
  uid: string;
  email?: string;
  name?: string;
  role?: unknown;
};

async function startTestServer(
  verifyToken: (token: string) => Promise<TestToken>
) {
  const app = express();
  app.use(express.json());
  const authenticate = createAuthMiddleware(verifyToken);

  app.get('/identity', authenticate, (req, res) => {
    res.json(req.authUser);
  });
  app.post(
    '/inspection',
    authenticate,
    requireRole('engineer', 'admin'),
    (_req, res) => res.json({ ok: true })
  );
  app.post(
    '/repair',
    authenticate,
    requireRole('officer', 'engineer', 'admin'),
    (_req, res) => res.json({ ok: true })
  );
  app.post(
    '/reset',
    authenticate,
    requireRole('admin'),
    (_req, res) => res.json({ ok: true })
  );

  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  return {
    server,
    url: `http://127.0.0.1:${address.port}`,
  };
}

async function closeServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

test('requires a bearer token before calling the verifier', async () => {
  let verifierCalled = false;
  const { server, url } = await startTestServer(async () => {
    verifierCalled = true;
    return { uid: 'user-1' };
  });

  try {
    const response = await fetch(`${url}/identity`);
    assert.equal(response.status, 401);
    assert.equal(verifierCalled, false);
  } finally {
    await closeServer(server);
  }
});

test('treats a verified token without a role claim as citizen only', async () => {
  const { server, url } = await startTestServer(async () => ({ uid: 'citizen-1' }));

  try {
    const identity = await fetch(`${url}/identity`, {
      headers: { Authorization: 'Bearer verified-token' },
    });
    assert.deepEqual(await identity.json(), {
      uid: 'citizen-1',
      role: 'citizen',
    });

    const repair = await fetch(`${url}/repair`, {
      method: 'POST',
      headers: { Authorization: 'Bearer verified-token' },
    });
    assert.equal(repair.status, 403);
  } finally {
    await closeServer(server);
  }
});

test('does not trust request body role values for privileged authorization', async () => {
  const { server, url } = await startTestServer(async () => ({
    uid: 'citizen-1',
    role: 'citizen',
  }));

  try {
    const response = await fetch(`${url}/inspection`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer verified-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'admin', inspectorName: 'Claimed Admin' }),
    });
    assert.equal(response.status, 403);

    const reset = await fetch(`${url}/reset`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer verified-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(reset.status, 403);
  } finally {
    await closeServer(server);
  }
});

test('requires a verified admin claim for demo reset', async () => {
  const { server, url } = await startTestServer(async (token) => ({
    uid: `${token}-uid`,
    role: token,
  }));

  try {
    const officerReset = await fetch(`${url}/reset`, {
      method: 'POST',
      headers: { Authorization: 'Bearer officer' },
    });
    assert.equal(officerReset.status, 403);

    const adminReset = await fetch(`${url}/reset`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin' },
    });
    assert.equal(adminReset.status, 200);
  } finally {
    await closeServer(server);
  }
});

test('allows only trusted officer and engineer claims for their operations', async () => {
  const { server, url } = await startTestServer(async (token) => ({
    uid: `${token}-uid`,
    role: token,
  }));

  try {
    const repair = await fetch(`${url}/repair`, {
      method: 'POST',
      headers: { Authorization: 'Bearer officer' },
    });
    assert.equal(repair.status, 200);

    const officerInspection = await fetch(`${url}/inspection`, {
      method: 'POST',
      headers: { Authorization: 'Bearer officer' },
    });
    assert.equal(officerInspection.status, 403);

    const engineerInspection = await fetch(`${url}/inspection`, {
      method: 'POST',
      headers: { Authorization: 'Bearer engineer' },
    });
    assert.equal(engineerInspection.status, 200);
  } finally {
    await closeServer(server);
  }
});

test('fails closed when verification is unavailable or the token is invalid', async () => {
  const { server, url } = await startTestServer(async (token) => {
    if (token === 'expired') {
      throw Object.assign(new Error('expired'), { code: 'auth/id-token-expired' });
    }
    throw new Error('verification backend unavailable');
  });

  try {
    const expired = await fetch(`${url}/identity`, {
      headers: { Authorization: 'Bearer expired' },
    });
    assert.equal(expired.status, 401);

    const unavailable = await fetch(`${url}/identity`, {
      headers: { Authorization: 'Bearer unavailable' },
    });
    assert.equal(unavailable.status, 503);
  } finally {
    await closeServer(server);
  }
});
