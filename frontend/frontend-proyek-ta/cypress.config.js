/* global process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'cypress';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const readBackendEnvVar = (key) => {
  try {
    const envPath = path.resolve(
      __dirname,
      '../../backend/backend-proyek-ta/.env'
    );
    if (!fs.existsSync(envPath)) return '';
    const line = fs
      .readFileSync(envPath, 'utf8')
      .split(/\r?\n/)
      .find((l) => l.trim().startsWith(`${key}=`));
    return line ? line.slice(line.indexOf('=') + 1).trim() : '';
  } catch {
    return '';
  }
};

export default defineConfig({
  e2e: {
    baseUrl: 'http://localhost:5173',
    viewportWidth: 1280,
    viewportHeight: 720,
    env: {
      apiUrl: 'http://localhost:5000/api',
      users: {
        admin: {
          email: 'admin@tokobanvelg.com',
          password: 'password123',
        },
        owner: {
          email: 'owner@tokobanvelg.com',
          password: 'password123',
        },
      },
    },
    setupNodeEvents(_on, config) {
      if (!config.env.XENDIT_WEBHOOK_TOKEN) {
        config.env.XENDIT_WEBHOOK_TOKEN =
          process.env.XENDIT_WEBHOOK_TOKEN ||
          readBackendEnvVar('XENDIT_WEBHOOK_TOKEN');
      }
      return config;
    },
  },
});
