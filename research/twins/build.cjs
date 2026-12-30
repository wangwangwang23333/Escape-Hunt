'use strict';
const fs=require('node:fs'), path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
let page=read('table.html');
for(const file of ['../../public/genes.js','../../public/gas.js','../../public/twins/core.js','scenery.js','table.js']){
 const js=read(file),tag='<script src="'+file+'"></script>';
 if(!page.includes(tag)||js.includes('</script>'))throw Error('Cannot embed '+file);
 page=page.replace(tag,()=>'<script>'+js+'</script>');
}
page=page.replace('<link rel="stylesheet" href="table.css">',()=>'<style>'+read('table.css')+'</style>');
const dest=path.resolve(process.argv[2]||path.join(__dirname,'../../../outputs/双塔逃生-试玩.html'));
fs.mkdirSync(path.dirname(dest),{recursive:true});
fs.writeFileSync(dest,page);
console.log(dest);
