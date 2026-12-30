import { randomBytes } from 'node:crypto';

/** How often a generated name may collide with an existing one before the sign-up is given up. */
export const USERNAME_ATTEMPTS = 4;

/** A login alias for someone who was never asked for one. It says nothing about them, least of all their email. */
export const generateUsername = () => `player_${randomBytes(4).toString('hex')}`;
