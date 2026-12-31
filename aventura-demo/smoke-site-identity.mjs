import assert from 'node:assert/strict';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';
const base = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/';
const archive = ["jueguitos/","invitaciones/","regalos-digitales/","carta-digital/","regalo-cumpleanos/","calendario-sorpresas/","preguntas-para-parejas/","aventura-digital/","invitacion-digital/"];
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  for (const path of archive) {
    const res = await page.goto(new URL(path,base).href);
    assert.equal(res.status(),200,path);
    assert.ok(page.url().endsWith('/'+path),path);
    assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'),'noindex,follow');
    assert.match(await page.locator('main').innerText(),/ya no está disponible/);
    assert.equal(await page.locator('a[href*="#crear="]').count(),0,path);
  }
  await page.goto(new URL('jueguitos/',base).href);
  await page.getByRole('link',{name:'Ir al juego'}).click();
  assert.match(await page.title(),/Dan: Historias de la Costa/);
  assert.equal(new URL(page.url()).hash,'');
  assert.match(await page.locator('#world').getAttribute('src'),/aventura-demo\/leonida\//);
  await page.goto(new URL('for-ia/',base).href);
  assert.match(await page.locator('main').innerText(),/ya no ofrece esos creadores/);
  const sitemap = await (await page.request.get(new URL('sitemap.xml',base).href)).text();
  assert.match(sitemap,/<loc>https:\/\/tikk\.cl\/<\/loc>/);
  for (const path of archive) assert.ok(!sitemap.includes('https://tikk.cl/'+path+'</loc>'),path);
  console.log('Real entry and 9 archival routes verified in Chromium.');
} finally { await browser.close(); }
