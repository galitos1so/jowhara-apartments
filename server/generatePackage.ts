import fs from 'node:fs';
import path from 'node:path';
import { getDb, closeDb } from './db.js';
import { seedIfEmpty } from './seed.js';
import { buildAutomatedExcelWorkbook, buildOfficialFormDocx } from './utils/exporters.js';

async function main() {
  getDb();
  seedIfEmpty();

  const outDir = path.join(process.cwd(), 'exports');
  const formsDir = path.join(outDir, 'forms');
  fs.mkdirSync(formsDir, { recursive: true });

  const excelBuf = await buildAutomatedExcelWorkbook();
  const excelPath = path.join(outDir, 'Furnished_Apartment_Management_System.xlsx');
  fs.writeFileSync(excelPath, excelBuf);
  console.log(`Generated Excel workbook: ${excelPath} (${excelBuf.byteLength} bytes)`);

  for (let i = 0; i < 15; i++) {
    const { filename, buffer } = await buildOfficialFormDocx(i);
    const formPath = path.join(formsDir, filename);
    fs.writeFileSync(formPath, buffer);
  }
  console.log(`Generated 15 editable Word forms in: ${formsDir}`);
  closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
