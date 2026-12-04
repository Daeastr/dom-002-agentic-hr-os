import { pathToFileURL } from 'node:url';

export function getSolutionInfo() {
  return {"id":"dom-002-agentic-hr-os","name":"Agentic HR OS","independent":true};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(getSolutionInfo()));
}
