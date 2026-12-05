import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHrApp } from './server.mjs';
import { bootstrapFixtures } from './fixtures.mjs';
import { HR_ROLES, HR_TIERS } from './auth/policy.mjs';

export function getSolutionInfo() {
  return {
    id: 'dom-002-agentic-hr-os',
    name: 'Agentic HR OS',
    version: '0.1.0',
    independent: true,
    hierarchyTiers: HR_TIERS,
  };
}

export { createHrApp, HR_ROLES, HR_TIERS };

let defaultApp = null;

function getDefaultApp() {
  if (!defaultApp) {
    const app = createHrApp();
    if ((process.env.VERCEL || process.env.AUTO_BOOTSTRAP_FIXTURES === 'true') && app.repo.listActors().length === 0) {
      const dataDir = path.dirname(app.repo.dbPath);
      app.close();
      bootstrapFixtures({ dataDir });
      defaultApp = createHrApp({ dataDir });
    } else {
      defaultApp = app;
    }
  }
  return defaultApp;
}

export default function handler(req, res) {
  return getDefaultApp().handler(req, res);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(getSolutionInfo()));
}
