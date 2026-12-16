// node scripts/build-presentation.cjs --portable writes the single-file handoff.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const script = source => '<script>'+source.replace(/<\/script/gi,'<\\/script')+'</script>';
const inline = file => read(file)
  .replace(/<script src="(assets\/[^"]+)"><\/script>/g, (_,source)=>script(read(source)))
  .replace(/<link rel="stylesheet" href="(assets\/[^"]+)">/g, (_,source)=>'<style>'+read(source)+'</style>');

const pages = {'apartment-84.html':inline('apartment-84.html'),'feeder.html':inline('feeder.html')};
const files = {};
function add(file){
  const type = {jpg:'image/jpeg',png:'image/png',glb:'model/gltf-binary'}[file.split('.').at(-1)];
  files[file] = [type,fs.readFileSync(path.join(root,file)).toString('base64')];
}
// Only the clay preview meshes are visible in flight. Fixed-camera finishes
// are the 20 high-resolution render plates, including all three moods.
for(const v of ['overview','living','window','room4','detail']){
  for(const finish of ['clay','warm','modern-night','blue']){
    const key = v+'-'+finish;
    const use = {'detail-warm':'wood','detail-modern-night':'modern','room4-blue':'blue'}[key];
    add(use ? 'assets/presentation/images/gpt-'+use+'.jpg'
            : 'assets/renders/'+key+(v==='overview'?'.png':'.jpg'));
  }
}
for(const file of ['sofa-preview.glb','cat-living.glb'])add('assets/furniture/'+file);
const payload = {
  pages, files, gltf: read('assets/three/GLTFLoader.js'),
  utils: read('assets/three/BufferGeometryUtils.js'),
  credits: read('assets/furniture/CREDITS.md')+'\n'+read('assets/three/LICENSE')
};

function install({pages,files,gltf,utils,credits}){
  const urls = new Map();
  const url = (bytes,type) => URL.createObjectURL(new Blob([bytes],{type}));
  let moduleURL;
  window.saiPack = {
    pages,credits,
    asset(file){
      if(!urls.has(file)){
        const [type,encoded] = files[file];
        const raw = atob(encoded), bytes = new Uint8Array(raw.length);
        for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
        urls.set(file,url(bytes,type));
        delete files[file];
      }
      return urls.get(file);
    },
    loader(){
      if(!moduleURL){
        const dep=url(utils,'text/javascript');
        moduleURL=url(gltf.replace('./BufferGeometryUtils.js',dep),'text/javascript');
      }
      return moduleURL;
    }
  };
}
const bundle=script('('+install.toString()+')('+JSON.stringify(payload).replace(/</g,'\\u003c')+');');
const output = inline('presentation.html')
  .replace('</main>',()=>'</main>\n'+bundle)
  .replace(/<img([^>]*?)src="(assets\/presentation\/images\/[^"]+\.(?:jpg|png))"/g,(_,attrs,file)=>{
    const bytes=fs.readFileSync(path.join(root,file)).toString('base64');
    return '<img'+attrs+'src="data:image/'+(file.endsWith('.png')?'png':'jpeg')+';base64,'+bytes+'"';
  });
// Check the outer document and both embedded scenes before writing the file.
for(const html of [output, ...Object.values(pages)]){
  const resource=/<(?:script|link|img|iframe|video|source|audio)\b[^>]*?\s(?:src|href|poster)\s*=\s*["'](?!data:|#)([^"']+)/i.exec(html);
  if(resource)throw new Error('발표 파일에 외부 리소스 경로가 남아 있습니다. '+resource[1]);
}
fs.mkdirSync(path.join(root,'outputs'),{recursive:true});
const portable=process.argv.includes('--portable');
const destination=portable?'outputs/catalog-portable.html':'outputs/catalog.html';
fs.writeFileSync(path.join(root,destination),output);
// Refresh the previous presentation path for presenters who bookmarked it.
const legacy = path.join(root,'outputs/Sai.html');
if(!portable && fs.existsSync(legacy))fs.writeFileSync(legacy,output);
console.log(destination, (Buffer.byteLength(output)/1048576).toFixed(1),'MiB');
