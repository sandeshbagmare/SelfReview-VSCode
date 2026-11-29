interface WebviewResources {
  readonly scriptUri: string;
  readonly styleUri: string;
  readonly cspSource: string;
  readonly nonce: string;
}

const attribute = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

/** Creates the isolated document from host-owned packaged resource locations. */
export function renderWebviewHtml(resources: WebviewResources): string {
  const policy = `default-src 'none'; script-src 'nonce-${resources.nonce}'; style-src ${resources.cspSource}; img-src ${resources.cspSource} data:; font-src ${resources.cspSource}; base-uri 'none'; form-action 'none';`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${attribute(policy)}"><link rel="stylesheet" href="${attribute(resources.styleUri)}"><title>SelfReview</title></head><body><div id="root"></div><script nonce="${attribute(resources.nonce)}" src="${attribute(resources.scriptUri)}"></script></body></html>`;
}
