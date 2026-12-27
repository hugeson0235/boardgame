import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';

const MAX_OPTIONS_LENGTH = 16 * 1024;

const createBody = z.object({
  gameId: z.string().min(1).max(64),
  mode: z.enum(['ranked', 'casual']),
  variant: z.string().min(1).max(64).optional(),
  maxPlayers: z.number().int().positive().optional(),
  options: z
    .record(z.unknown())
    .default({})
    .refine((options) => JSON.stringify(options).length <= MAX_OPTIONS_LENGTH, 'options is too large'),
});
const idParams = z.object({ id: z.string().min(1).max(64) });
const codeParams = z.object({ code: z.string().min(1).max(64) });

export function registerRoomRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { registry, rooms, sessions } = ctx;

  app.get('/api/games', async () => ({ games: registry.listMetadata() }));

  app.get('/api/rooms', async () => ({ rooms: rooms.listRooms() }));

  app.post('/api/rooms', async (request, reply) => {
    const identity = await sessions.requireIdentity(request);
    const room = await rooms.createRoom(identity, createBody.parse(request.body));
    return reply.status(201).send({ room });
  });

  app.get('/api/rooms/:id', async (request) => ({
    room: await rooms.getRoom(idParams.parse(request.params).id),
  }));

  app.post('/api/rooms/join/:code', async (request) => {
    const identity = await sessions.requireIdentity(request);
    return { room: await rooms.joinRoom(identity, codeParams.parse(request.params).code) };
  });

  app.post('/api/rooms/:id/leave', async (request) => {
    const identity = await sessions.requireIdentity(request);
    return { ok: true, ...(await rooms.leaveRoom(identity, idParams.parse(request.params).id)) };
  });
}
