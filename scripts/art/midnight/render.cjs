const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined}),page=await browser.newPage({viewport:{width:800,height:880}});
 await page.goto('file://'+__dirname+'/troll.html');await page.waitForTimeout(400);
 await page.screenshot({path:process.argv[2]||__dirname+'/troll.png',omitBackground:true});await browser.close();
})();
