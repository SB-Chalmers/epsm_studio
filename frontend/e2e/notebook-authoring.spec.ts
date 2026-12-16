// SPDX-License-Identifier: MIT
import { expect, test, type Page } from '@playwright/test';

async function start(page:Page,entry:string,preset:RegExp){
 await page.goto('/login');await page.getByRole('button',{name:'Login with Chalmers CID'}).click();await expect(page).toHaveURL(/\/home$/);
 await page.goto('/projects/demo-alex-landala/studies/new');await page.getByRole('button',{name:new RegExp(`^${entry} `)}).click();await page.getByRole('button',{name:preset}).click();await expect(page).toHaveURL(/\/question$/);
}
const chapter=(page:Page,name:string)=>page.getByRole('navigation',{name:'Study chapters'}).getByRole('link',{name:new RegExp(name)});

test('unapplied range edits recover independently and cannot become zero or silently disappear',async({page})=>{
 await start(page,'Explore',/^Training data /);await chapter(page,'Inputs & changes').click();
 const discovery=page.locator('.nb-discovery');await page.getByRole('button',{name:'Add input',exact:true}).click();await discovery.getByRole('button',{name:/^Footprint area/}).click();
 await page.getByRole('spinbutton',{name:/^Minimum/}).fill('');await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
 await chapter(page,'Conditions').click();await page.reload();await chapter(page,'Inputs & changes').click();await page.getByRole('button',{name:'Add input',exact:true}).click();await discovery.getByRole('button',{name:/^Footprint area/}).click();
 await expect(page.getByRole('spinbutton',{name:/^Minimum/})).toHaveValue('');await page.getByRole('button',{name:'Apply input',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Enter both range bounds');
 await page.getByRole('button',{name:'Add input',exact:true}).click();await discovery.getByRole('button',{name:/^Heating setpoint/}).click();await page.getByRole('button',{name:'Fixed',exact:true}).click();await page.getByRole('spinbutton',{name:/^Fixed value/}).fill('21');await page.getByRole('button',{name:'Apply input',exact:true}).click();
 await expect(page.getByText('Unapplied edits retained',{exact:true})).toBeVisible();await chapter(page,'Review').click();await expect(page.getByRole('button',{name:'Accept authoring review'})).toBeDisabled();
 await chapter(page,'Inputs & changes').click();await page.getByRole('button',{name:'Discard unapplied edits'}).click();await expect(page.getByText('Unapplied edits retained',{exact:true})).toHaveCount(0);
 await chapter(page,'Review').click();await expect(page.getByRole('button',{name:'Accept authoring review'})).toBeEnabled();
});

test('fixed assessment skips irrelevant authoring and keeps delivery destinations in Execution',async({page})=>{
 await start(page,'Assess',/^Fixed assessment /);await expect(page.getByText('Studio server',{exact:true})).toHaveCount(0);await chapter(page,'Review').click();await expect(page.getByRole('button',{name:'Accept authoring review'})).toBeEnabled();await page.getByRole('button',{name:'Accept authoring review'}).click();await expect(page.getByRole('heading',{name:'Studio server',exact:true})).toBeVisible();
});

test('fixed assessment continues through optional chapters in order and supplied weather applies without blocking review',async({page})=>{
 await start(page,'Assess',/^Fixed assessment /);const go=async(label:RegExp,url:RegExp)=>{await page.getByRole('button',{name:label}).click();await expect(page).toHaveURL(url);};
 await go(/^Continue$/,/\/buildings$/);
 await expect(page.getByRole('button',{name:'Skip to Conditions',exact:true})).toBeVisible();
 await go(/^Continue to Inputs & changes \(optional\)/,/\/inputs$/);
 await go(/^Continue to Experiment design \(optional\)/,/\/design$/);
 await go(/^Continue$/,/\/conditions$/);
 const stations=page.getByRole('group',{name:'Weather locations',exact:true});await stations.getByRole('checkbox',{name:/Select location Stockholm/}).check();
 await expect(page.getByText(/Weather edits retained/)).toHaveCount(0);await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
 await go(/^Continue$/,/\/outputs$/);await go(/^Continue$/,/\/review$/);
 await expect(page.getByText(/unfinished weather selection edits/)).toHaveCount(0);await expect(page.getByRole('button',{name:'Accept authoring review'})).toBeEnabled();
});

test('paired weather comparisons keep physical inputs fixed without forcing a baseline',async({page})=>{
 await start(page,'Compare',/^Compare weather /);await chapter(page,'Inputs & changes').click();await page.getByRole('button',{name:'Add input',exact:true}).click();await page.locator('.nb-discovery').getByRole('button',{name:/^Footprint area/}).click();
 await expect(page.getByRole('button',{name:'Fixed',exact:true})).toBeEnabled();await expect(page.getByRole('button',{name:'Compare choices',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Vary a range',exact:true})).toBeDisabled();
 await chapter(page,'Buildings & reference').click();await expect(page.getByRole('checkbox',{name:'Request changes against a reference'})).toHaveCount(0);await expect(page.getByText('Fixed physical inputs, explicitly paired weather and engines. Absolute results; no baseline is implied.')).toBeVisible();
});

test('an explicitly requested reference requires confirmation and stays separate from physical preparation',async({page})=>{
 await start(page,'Compare',/^Compare constructions /);await chapter(page,'Buildings & reference').click();await page.getByRole('checkbox',{name:'Request changes against a reference'}).check();await chapter(page,'Review').click();await expect(page.getByRole('button',{name:'Accept authoring review'})).toBeDisabled();
 await chapter(page,'Inputs & changes').click();await page.getByRole('button',{name:'Add input',exact:true}).click();await page.locator('.nb-discovery').getByRole('button',{name:/^Fabric package/}).click();await page.getByText('Scope, bounds & applicability',{exact:true}).click();await page.getByRole('checkbox',{name:/Use each building’s unchanged input/}).check();
 await chapter(page,'Review').click();await expect(page.getByRole('button',{name:'Accept authoring review'})).toBeEnabled();await expect(page.getByText('No prepared plan or frozen reference',{exact:true})).toBeVisible();
});

test('notebook discovery and diagrams fit desktop and mobile with keyboard access',async({page},info)=>{
 await start(page,'Explore',/^Training data /);
 await chapter(page,'Experiment design').click();await expect(page.getByRole('figure',{name:'How the selected inputs form the experiment'})).toBeVisible();
 await page.setViewportSize({width:1440,height:1024});await page.screenshot({path:info.outputPath('notebook-design-desktop.png'),animations:'disabled'});
 await chapter(page,'Inputs & changes').click();await page.getByRole('textbox',{name:'Find a physical input'}).fill('insulation');await expect(page.locator('.nb-discovery').getByRole('button',{name:/^Fabric package/})).toBeVisible();
 await page.getByRole('textbox',{name:'Find a physical input'}).press('Tab');await expect(page.getByRole('button',{name:'All inputs',exact:true})).toBeFocused();
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:info.outputPath('notebook-inputs-mobile.png'),animations:'disabled'});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 await page.setViewportSize({width:1440,height:1024});await page.goto('/projects/demo-alex-landala/studies/new');await page.getByRole('button',{name:/^Compare What/}).click();await page.getByRole('button',{name:/^Compare constructions /}).click();await chapter(page,'Experiment design').click();await expect(page.getByRole('combobox',{name:'Method',exact:true})).toHaveValue('grid');await page.screenshot({path:info.outputPath('notebook-grid-desktop.png'),animations:'disabled'});
});
