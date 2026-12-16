const {readFileSync, lstatSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');

// Only the small native helper must be executable outside the app archive.
// Its expected digest lives inside the launcher's integrity-checked ASAR.
function verifiedWheel(resources, expected) {
  try {
    const file = join(resources, 'wheel.exe');
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size !== expected.size || stat.size > 8*1024*1024) return null;
    const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
    return hash === expected.sha256 ? file : null;
  } catch { return null; }
}

function lockWindow(session, contents) {
  const local = pathToFileURL(join(__dirname,'index.html')).href;
  function allow(sender, permission, details) {
    return permission === 'fullscreen' && sender === contents && !contents.isDestroyed() &&
      contents.mainFrame.url === local && details?.isMainFrame !== false &&
      (!details?.requestingUrl || details.requestingUrl === local);
  }
  session.setPermissionCheckHandler((sender, permission, _origin, details) => allow(sender,permission,details));
  session.setPermissionRequestHandler((sender, permission, reply, details) => reply(allow(sender,permission,details)));
  contents.setWindowOpenHandler(() => ({action:'deny'}));
  contents.on('will-attach-webview', event => event.preventDefault());
  // A context reset needs a fresh document. Allow only a reload of the
  // same packaged page, without URL parameters, fragments or other files.
  contents.on('will-navigate', (event, url) => {
    if (contents.mainFrame.url !== local || (event.url ?? url) !== local) event.preventDefault();
  });
}

module.exports = {verifiedWheel, lockWindow};
