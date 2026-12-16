// Deletes the local database so the next start re-seeds it from data/mvp-seed.json.
import fs from "fs";
import path from "path";

const dir = path.join(process.cwd(), "data");
let removed = 0;
for (const f of fs.readdirSync(dir)) {
  if (/^vidci\.db(-.*)?$/.test(f)) {
    fs.rmSync(path.join(dir, f));
    removed++;
  }
}
console.log(removed ? `Removed ${removed} database file(s). Restart the app to re-seed.` : "No database found; nothing to reset.");
