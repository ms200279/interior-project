// node scripts/build-presentation.cjs — portable presentation for the lecture hall.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const script = source => '<script>'+source.replace(/<\/script/gi,'<\\/script')+'</script>';
const inline = file => read(file)
  .replace(/<script src="(assets\/[^"]+)"><\/script>/g, (_,source)=>script(read(source)))
  .replace(/<link rel="stylesheet" href="(assets\/[^"]+)">/g, (_,source)=>'<style>'+read(source)+'</style>');

// The only interactive scene is the feeder. Keep a single iframe and inline
// exactly the product plates and gallery photos referenced in the document.
const feeder = inline('feeder.html');
const bundle = script('window.saiFeeder='+JSON.stringify(feeder).replace(/</g,'\\u003c')+';');
const output = inline('presentation.html')
  .replace('</main>',()=>'</main>\n<!--\n'+read('assets/three/LICENSE')+'\n-->\n'+bundle)
  .replace(/<img([^>]*?)src="(assets\/presentation\/images\/[^"]+\.(?:jpg|png))"/g,(_,attrs,file)=>{
    const bytes=fs.readFileSync(path.join(root,file)).toString('base64');
    return '<img'+attrs+'src="data:image/'+(file.endsWith('.png')?'png':'jpeg')+';base64,'+bytes+'"';
  });
if(/(?:src|href)="assets\//.test(output))throw new Error('발표 파일에 외부 리소스 경로가 남아 있습니다.');
fs.mkdirSync(path.join(root,'outputs'),{recursive:true});
fs.writeFileSync(path.join(root,'outputs/catalog.html'),output);
// Refresh the previous presentation path for presenters who bookmarked it.
const legacy = path.join(root,'outputs/Sai.html');
if(fs.existsSync(legacy))fs.writeFileSync(legacy,output);
console.log('outputs/catalog.html', (Buffer.byteLength(output)/1048576).toFixed(1),'MiB');
