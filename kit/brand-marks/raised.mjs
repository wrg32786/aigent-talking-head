// Draw the kit's raised tile as a standalone transparent brand asset.
// In: a cleaned PNG and output path.
// Out: a PNG using the same canvas painter as a live brand placement.
import { readFile,writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { findChrome } from '../chrome.mjs';

export async function raisedTile(source,destination) {
  const image = (await readFile(source)).toString('base64');
  const browser = await chromium.launch({executablePath:findChrome()});
  try {
    const page = await browser.newPage();
    await page.addScriptTag({path:fileURLToPath(new URL('../logo-tile.cjs',import.meta.url))});
    const png = await page.evaluate(async data=>{
      const mark = new Image();
      mark.src = 'data:image/png;base64,'+data;
      await mark.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 600;
      const ctx = canvas.getContext('2d');
      ctx.translate(300,292);
      LogoTile.drawPlate(ctx,mark,484);
      return canvas.toDataURL().split(',')[1];
    },image);
    await writeFile(destination,Buffer.from(png,'base64'));
  } finally { await browser.close(); }
}
