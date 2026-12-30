const fs = require('fs');
const http = require('http');
const path = require('path');

process.env.NODE_ENV = 'production';
process.env.HOSTNAME = '0.0.0.0';

const standaloneServer = path.join(__dirname, '.next', 'standalone', 'server.js');

if (fs.existsSync(standaloneServer)) {
  const standaloneDir = path.dirname(standaloneServer);
  const srcStatic = path.join(__dirname, '.next', 'static');
  const destStatic = path.join(standaloneDir, '.next', 'static');
  const srcPublic = path.join(__dirname, 'public');
  const destPublic = path.join(standaloneDir, 'public');

  try {
    if (fs.existsSync(srcStatic) && !fs.existsSync(destStatic)) {
      fs.cpSync(srcStatic, destStatic, { recursive: true });
    }
    if (fs.existsSync(srcPublic) && !fs.existsSync(destPublic)) {
      fs.cpSync(srcPublic, destPublic, { recursive: true });
    }
  } catch (err) {
    console.warn('Skipping runtime static asset copy:', err?.message || err);
  }

  require(standaloneServer);
} else {
  const next = require('next');

  const hostname = '0.0.0.0';
  const port = parseInt(process.env.PORT || '8080', 10);

  const app = next({ dev: false, hostname, port, dir: __dirname });
  const handle = app.getRequestHandler();

  app
    .prepare()
    .then(() => {
      http
        .createServer((req, res) => {
          handle(req, res);
        })
        .listen(port, hostname, () => {
          console.log(`> Ready on http://${hostname}:${port}`);
        });
    })
    .catch((err) => {
      console.error('Failed to start Next.js server:', err);
      process.exit(1);
    });
}
