const LANG = "windie-ink";

const clone = value => JSON.parse(JSON.stringify(value));

const uid = () =>
  Date.now().toString(36) +
  "-" +
  Math.random().toString(36).slice(2, 12);

const SHAPES = [
  "line",
  "arrow",
  "rectangle",
  "ellipse",
  "circle",
  "triangle",
  "diamond"
];

const PAPER_PATTERNS = ['ruled', 'square', 'dots', 'none'];
const paperSettings = board => board.paper || {pattern:'ruled', spacing:32};

// Local font stacks work offline and are shared by layout, editing and export.
const TEXT_FONTS = [
  ['sans-serif','Default','sans-serif'],
  ['Arial','Arial','Arial, sans-serif'],
  ['Calibri','Calibri','Calibri, sans-serif'],
  ['Segoe UI','Segoe UI','"Segoe UI", sans-serif'],
  ['Verdana','Verdana','Verdana, sans-serif'],
  ['Tahoma','Tahoma','Tahoma, sans-serif'],
  ['Trebuchet MS','Trebuchet MS','"Trebuchet MS", sans-serif'],
  ['Georgia','Georgia','Georgia, serif'],
  ['Times New Roman','Times New Roman','"Times New Roman", serif'],
  ['Consolas','Consolas','Consolas, monospace'],
  ['Courier New','Courier New','"Courier New", monospace'],
  ['Comic Sans MS','Comic Sans MS','"Comic Sans MS", cursive']
];
const textStyle = (value={}) => ({
  fontFamily:TEXT_FONTS.some(([id])=>id===value.fontFamily)?value.fontFamily:'sans-serif',
  bold:value.bold===true,italic:value.italic===true
});
const textFamilyCss = value => TEXT_FONTS.find(([id])=>id===value)?.[2]||'sans-serif';
const textFontCss = (size,value={}) => {
  const style=textStyle(value);
  return (style.italic?'italic ':'normal ')+(style.bold?'700 ':'400 ')+size+'px '+textFamilyCss(style.fontFamily);
};

// Paper coordinates and camera coordinates are independent of the viewport bitmap.
const paperViewWidth = board => board.viewWidth || board.width;
const cameraScale = (board, zoom, width) => Math.max(1,width) * zoom / paperViewWidth(board);
const screenToWorld = (x,y,camera) => [camera.x+x/camera.scale,camera.y+y/camera.scale];
const worldToScreen = (x,y,camera) => [(x-camera.x)*camera.scale,(y-camera.y)*camera.scale];
function zoomCamera(board,session,width,height,next,anchor) {
  const old={x:session.viewX||0,y:session.viewY||0,scale:cameraScale(board,session.zoom||1,width)};
  const [px,py]=anchor||[width/2,height/2];
  const [wx,wy]=screenToWorld(px,py,old);
  session.zoom=Math.max(.01,Math.min(16,next));
  const scale=cameraScale(board,session.zoom,width);
  session.viewX=wx-px/scale;session.viewY=wy-py/scale;
}

// ---------- Data validation ----------

function validate(board) {
  if (
    !board ||
    board.version !== 1 ||
    typeof board.id !== "string" ||
    !Number.isFinite(board.width) ||
    !Number.isFinite(board.height) ||
    board.width < 100 ||
    board.width > 4000 ||
    board.height < 100 ||
    board.height > 8000 ||
    !Array.isArray(board.strokes)
  ) {
    throw Error("Invalid board data.");
  }

  if (board.viewWidth !== undefined && (!Number.isFinite(board.viewWidth) ||
    board.viewWidth < 100 || board.viewWidth > board.width)) {
    throw Error("Invalid paper reference width.");
  }

  if (board.paper !== undefined && (!board.paper || !PAPER_PATTERNS.includes(board.paper.pattern) ||
    !Number.isFinite(board.paper.spacing) || board.paper.spacing<12 || board.paper.spacing>96)) {
    throw Error('Invalid paper settings.');
  }
  const ids = new Set();

  for (const stroke of board.strokes) {
    if (
      !stroke ||
      typeof stroke.id !== "string" ||
      ids.has(stroke.id) ||
      !["pen", "highlight", "image", "text", ...SHAPES].includes(stroke.tool) ||
      !/^#[0-9a-f]{6}$/i.test(stroke.color) ||
      !Number.isFinite(stroke.size) ||
      stroke.size < 1 ||
      stroke.size > 60 ||
      !Array.isArray(stroke.points) ||
      !stroke.points.length
    ) {
      throw Error("Invalid stroke data.");
    }

    if (stroke.tool === "image" && (
      typeof stroke.src !== "string" || stroke.src.length > 16 * 1024 * 1024 ||
      !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(stroke.src) ||
      stroke.points.length !== 2 ||
      stroke.points[1][0] <= stroke.points[0][0] ||
      stroke.points[1][1] <= stroke.points[0][1]
    )) throw Error("Invalid embedded image.");

    if (stroke.tool === "text" && (
      typeof stroke.text !== "string" || !stroke.text.trim() || stroke.text.length > 20000 ||
      !Number.isFinite(stroke.fontSize) || stroke.fontSize < 8 || stroke.fontSize > 120 ||
      (stroke.fontFamily!==undefined&&!TEXT_FONTS.some(([id])=>id===stroke.fontFamily)) ||
      (stroke.bold!==undefined&&typeof stroke.bold!=='boolean') ||
      (stroke.italic!==undefined&&typeof stroke.italic!=='boolean') ||
      (stroke.wrapWidth!==undefined && (!Number.isFinite(stroke.wrapWidth)||stroke.wrapWidth<16||stroke.wrapWidth>20000)) ||
      !Array.isArray(stroke.lines) || !stroke.lines.length || stroke.lines.length > 1000 ||
      stroke.lines.some(line=>typeof line!=="string") || stroke.lines.join("").length > 30000 ||
      stroke.points.length !== 2 || stroke.points[1][0] <= stroke.points[0][0] ||
      stroke.points[1][1] <= stroke.points[0][1]
    )) throw Error("Invalid text object.");

    ids.add(stroke.id);

    for (const point of stroke.points) {
      if (
        !Array.isArray(point) ||
        point.length !== 2 ||
        !point.every(Number.isFinite)
      ) {
        throw Error("Invalid coordinates.");
      }
    }
  }

  return board;
}

// ---------- Markdown storage ----------

function blocks(text) {
  const result = [];
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];

  let position = 0;
  let opening = null;

  for (const line of lines) {
    const match = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/.exec(line);

    if (!opening && match) {
      opening = {
        char: match[1][0],
        length: match[1].length,
        ink: match[2].trim() === LANG,
        from: position,
        body: position + line.length
      };
    } else if (
      opening &&
      match &&
      match[1][0] === opening.char &&
      match[1].length >= opening.length &&
      !match[2].trim()
    ) {
      if (opening.ink) {
        const raw = text.slice(opening.body, position).trim();

        try {
          result.push({
            from: opening.from,
            to: position + line.replace(/\r?\n$/, "").length,
            raw,
            board: validate(JSON.parse(raw))
          });
        } catch (_) {
          // Preserve invalid data instead of overwriting it.
        }
      }

      opening = null;
    }

    position += line.length;
  }

  return result;
}

function findBlock(text, id) {
  const matches = blocks(text).filter(block => block.board.id === id);

  if (matches.length !== 1) {
    throw Error("Board deleted, duplicate ID, or invalid data.");
  }

  return matches[0];
}

function fence(board) {
  return "```" + LANG + "\n" + JSON.stringify(board) + "\n```";
}

function patch(text, id, expected, board) {
  const block = findBlock(text, id);
  const next = JSON.stringify(board);

  if (block.raw !== expected && block.raw !== next) {
    throw Error("Data conflict: keep the draft and export JSON.");
  }

  return (
    text.slice(0, block.from) +
    fence(board) +
    text.slice(block.to)
  );
}

// ---------- Shared operations / local undo ----------

function applyChange(board, change) {
  if (change.paper) {
    if (change.paper.after===null) delete board.paper;
    else board.paper=clone(change.paper.after);
  }
  // Legacy minHeight is ignored: editing content must never resize the note viewport.
  const removing = new Set(
    change.remove.map(item => item.stroke.id)
  );

  board.strokes = board.strokes.filter(
    stroke => !removing.has(stroke.id)
  );

  for (const item of [...change.add].sort((a, b) => a.index - b.index)) {
    if (!board.strokes.some(stroke => stroke.id === item.stroke.id)) {
      board.strokes.splice(
        Math.min(item.index, board.strokes.length),
        0,
        clone(item.stroke)
      );
    }
  }
}

const inverse = change => ({
  remove: clone(change.add),
  add: clone(change.remove),
  ...(change.paper ? {paper:{before:clone(change.paper.after),after:clone(change.paper.before)}} : {})
});

// ---------- Geometry ----------

function hit(stroke, point, radius) {
  if (stroke.tool === "image" || stroke.tool === "text") return false; // Eraser only removes ink; select an image and press Delete.
  for (let i = 0; i < stroke.points.length; i++) {
    const a = stroke.points[i];
    const b = stroke.points[
      Math.min(i + 1, stroke.points.length - 1)
    ];

    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const squaredLength = dx * dx + dy * dy;

    const t = squaredLength
      ? Math.max(
          0,
          Math.min(
            1,
            ((point[0] - a[0]) * dx +
              (point[1] - a[1]) * dy) / squaredLength
          )
        )
      : 0;

    if (
      Math.hypot(
        point[0] - a[0] - t * dx,
        point[1] - a[1] - t * dy
      ) <= radius + stroke.size / 2
    ) {
      return true;
    }
  }

  return false;
}

function shapePoints(tool, a, b) {
  const [x1, y1] = a;
  const [x2, y2] = b;

  const left = Math.min(x1, x2);
  const right = Math.max(x1, x2);
  const top = Math.min(y1, y2);
  const bottom = Math.max(y1, y2);

  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;

  if (tool === "line") return [a, b];

  if (tool === "arrow") {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const length = Math.min(
      24,
      Math.hypot(x2 - x1, y2 - y1) * 0.3
    );

    const clamp = point => point;

    return [
      a,
      b,
      clamp([
        x2 - length * Math.cos(angle - 0.48),
        y2 - length * Math.sin(angle - 0.48)
      ]),
      b,
      clamp([
        x2 - length * Math.cos(angle + 0.48),
        y2 - length * Math.sin(angle + 0.48)
      ])
    ];
  }

  if (tool === "rectangle") {
    return [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
      [left, top]
    ];
  }

  if (tool === "triangle") {
    return [
      [cx, top],
      [right, bottom],
      [left, bottom],
      [cx, top]
    ];
  }

  if (tool === "diamond") {
    return [
      [cx, top],
      [right, cy],
      [cx, bottom],
      [left, cy],
      [cx, top]
    ];
  }

  if (tool === "ellipse" || tool === "circle") {
    const rx = tool === "circle"
      ? Math.min(right - left, bottom - top) / 2
      : (right - left) / 2;

    const ry = tool === "circle"
      ? rx
      : (bottom - top) / 2;

    return Array.from({ length: 65 }, (_, i) => {
      const angle = i * Math.PI * 2 / 64;

      return [
        cx + rx * Math.cos(angle),
        cy + ry * Math.sin(angle)
      ];
    });
  }

  return [a, b];
}

// ---------- SVG export ----------

function xml(value) {
  return String(value).replace(
    /[&<>"]/g,
    char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;"
    }[char])
  );
}

function svgText(board, colors) {
  const grid = [];

  const paper=paperSettings(board);
  const step=paper.spacing*Math.pow(2,Math.max(0,Math.ceil(Math.log2(Math.max(board.width,board.height)/(paper.spacing*300)))));
  let dots='';
  if (paper.pattern==='dots') {
    for (let y=step;y<board.height;y+=step)
      for (let x=step;x<board.width;x+=step)
        dots+='<circle cx="'+x+'" cy="'+y+'" r="1"/>';
  } else if (paper.pattern!=='none') {
    for (let y=step;y<board.height;y+=step) grid.push('M0 '+y+' H'+board.width);
    if (paper.pattern==='square') for (let x=step;x<board.width;x+=step) grid.push('M'+x+' 0 V'+board.height);
  }

  const items = [];

  const ordered = [
    ...board.strokes.filter(stroke => stroke.tool === "image"),
    ...board.strokes.filter(stroke => stroke.tool === "highlight"),
    ...board.strokes.filter(stroke => stroke.tool !== "highlight" && stroke.tool !== "image")
  ];

  for (const stroke of ordered) {
    if (stroke.tool === "image") {
      const [a,b] = stroke.points;
      items.push('<image x="'+a[0]+'" y="'+a[1]+'" width="'+(b[0]-a[0])+ 
        '" height="'+(b[1]-a[1])+'" preserveAspectRatio="none" href="'+xml(stroke.src)+'"/>');
      continue;
    }

    if (stroke.tool === "text") {
      const [a]=stroke.points;
      const color=xml(stroke.color.toLowerCase()==="#172536"?colors.ink:stroke.color);
      const style=textStyle(stroke);
      items.push('<text font-family="'+xml(textFamilyCss(style.fontFamily))+'" font-weight="'+(style.bold?'700':'400')+
        '" font-style="'+(style.italic?'italic':'normal')+'" font-size="'+stroke.fontSize+'" fill="'+color+'" xml:space="preserve">'+
        stroke.lines.map((line,index)=>'<tspan x="'+a[0]+'" y="'+(a[1]+stroke.fontSize+index*stroke.fontSize*1.3)+'">'+xml(line)+'</tspan>').join('')+'</text>');
      continue;
    }
    const color = xml(
      stroke.color.toLowerCase() === "#172536"
        ? colors.ink
        : stroke.color
    );

    const opacity = stroke.tool === "highlight" ? 0.28 : 1;
    const first = stroke.points[0];

    items.push(
      '<g opacity="' + opacity + '">' +
      '<circle cx="' + first[0] +
      '" cy="' + first[1] +
      '" r="' + stroke.size / 2 +
      '" fill="' + color + '"/>' +
      '<polyline points="' +
      stroke.points.map(point => point.join(",")).join(" ") +
      '" fill="none" stroke="' + color +
      '" stroke-width="' + stroke.size +
      '" stroke-linecap="round" stroke-linejoin="round"/>' +
      "</g>"
    );
  }

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    board.width +
    '" height="' + board.height +
    '" viewBox="0 0 ' + board.width + " " + board.height + '">' +
    '<rect width="100%" height="100%" fill="' +
    xml(colors.paper) + '"/>' +
    '<path d="' + grid.join(" ") +
    '" fill="none" stroke="' + xml(colors.grid) +
    '" stroke-width=".7"/>' +
    '<g fill="'+xml(colors.grid)+'">'+dots+'</g>' +
    items.join("") +
    "</svg>"
  );
}


// ---------- Selection and custom palette helpers ----------
function strokeBounds(strokes) {
  if (!strokes.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const stroke of strokes) for (const [x,y] of stroke.points) {
    minX = Math.min(minX,x); minY = Math.min(minY,y);
    maxX = Math.max(maxX,x); maxY = Math.max(maxY,y);
  }
  return {minX,minY,maxX,maxY};
}
function insidePolygon(points, point) {
  let inside = false;
  for (let i=0,j=points.length-1;i<points.length;j=i++) {
    const a=points[i],b=points[j];
    if ((a[1]>point[1]) !== (b[1]>point[1]) &&
      point[0] < (b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
  }
  return inside;
}
function pickStroke(board, point, radius=8) {
  const ordered = [...board.strokes.filter(s=>s.tool==='image'),
    ...board.strokes.filter(s=>s.tool==='highlight'),
    ...board.strokes.filter(s=>s.tool!=='highlight'&&s.tool!=='image')];
  for (let i=ordered.length-1;i>=0;i--) {
    const stroke=ordered[i];
    if (stroke.tool==='image'||stroke.tool==='text') {
      const [a,b]=stroke.points;
      if (point[0]>=a[0]&&point[0]<=b[0]&&point[1]>=a[1]&&point[1]<=b[1]) return stroke;
      continue;
    }
    if (hit(stroke,point,radius) ||
      (['rectangle','ellipse','circle','triangle','diamond'].includes(stroke.tool) &&
        insidePolygon(stroke.points,point))) return stroke;
  }
  return null;
}
function shiftedStroke(stroke,dx,dy) {
  return {...stroke,points:stroke.points.map(([x,y])=>[x+dx,y+dy])};
}
function boardForExport(board) {
  const bounds=strokeBounds(board.strokes);
  if(!bounds)return {...clone(board),width:1000,height:600};
  const padding=board.strokes.reduce((max,s)=>Math.max(max,s.size),32);
  const x=Math.floor(bounds.minX-padding),y=Math.floor(bounds.minY-padding);
  return {...clone(board),width:Math.max(1,Math.ceil(bounds.maxX+padding-x)),
    height:Math.max(1,Math.ceil(bounds.maxY+padding-y)),
    strokes:board.strokes.map(s=>shiftedStroke(s,-x,-y))};
}
function validHex(value,fallback) {
  return typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}
function contrastInk(hex) {
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    .map(c=>c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4));
  const l=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  return 1.05/(l+.05) > (l+.05)/.05 ? '#ffffff' : '#172536';
}
function mixHex(a,b,t) {
  return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+
    parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
}
function paintSelection(canvas, board, selectedIds, gesture) {
  const c=canvas.getContext('2d');
  const selected=new Set(selectedIds||[]);
  const box=strokeBounds(board.strokes.filter(s=>selected.has(s.id)));
  if (!box && gesture?.kind!=='marquee') return;
  const theme=canvas.ownerDocument.defaultView.getComputedStyle(canvas);
  const accent=theme.getPropertyValue('--ink-ui-accent').trim()||'#2563eb';
  const scale=canvas._inkCamera?.scale||1;
  c.save();c.lineWidth=1.5/scale;c.strokeStyle=accent;c.setLineDash([7/scale,5/scale]);
  if (box) c.strokeRect(box.minX-5,box.minY-5,box.maxX-box.minX+10,box.maxY-box.minY+10);
  if (gesture?.kind==='marquee') {
    const [x,y]=gesture.start,[tx,ty]=gesture.end;
    c.globalAlpha=.12;c.fillStyle=accent;c.fillRect(Math.min(x,tx),Math.min(y,ty),Math.abs(tx-x),Math.abs(ty-y));
    c.globalAlpha=1;c.strokeRect(Math.min(x,tx),Math.min(y,ty),Math.abs(tx-x),Math.abs(ty-y));
  }
  c.restore();
}


// ---------- Local clipboard images ----------
const imageCaches = new WeakMap();
const rasterTypes = new Set(['image/png','image/x-png','image/jpeg','image/jpg',
  'image/webp','image/gif','image/bmp','image/x-ms-bmp','image/avif']);
function imageRecord(src, doc) {
  let cache=imageCaches.get(doc);
  if (!cache) {cache=new Map();imageCaches.set(doc,cache);}
  let record=cache.get(src);
  if (record) return record;
  const image=new doc.defaultView.Image();
  record={image,loaded:false,error:false,listeners:new Set()};
  cache.set(src,record);
  record.ready=new Promise((resolve,reject)=>{
    image.onload=()=>{
      record.loaded=true;resolve(image);
      for (const redraw of record.listeners) redraw();
      record.listeners.clear();
    };
    image.onerror=()=>{
      record.error=true;reject(Error('Could not decode an embedded image.'));
      for (const redraw of record.listeners) redraw();
      record.listeners.clear();
    };
  });
  record.ready.catch(()=>{});
  image.src=src;
  return record;
}
async function rasterizeImage(file, doc) {
  if (!rasterTypes.has((file.type||'').toLowerCase())) throw Error('Unsupported clipboard image format.');
  if (file.size > 20*1024*1024) throw Error('Image is too large (maximum input: 20 MB).');
  const win=doc.defaultView,url=win.URL.createObjectURL(file);
  try {
    const image=new win.Image();
    await new Promise((resolve,reject)=>{
      image.onload=resolve;image.onerror=()=>reject(Error('This image could not be decoded.'));
      image.src=url;
    });
    const naturalWidth=image.naturalWidth,naturalHeight=image.naturalHeight;
    if (!naturalWidth||!naturalHeight) throw Error('Image has no readable dimensions.');
    const scale=Math.min(1,1600/Math.max(naturalWidth,naturalHeight));
    const out=doc.createElement('canvas');
    out.width=Math.max(1,Math.round(naturalWidth*scale));
    out.height=Math.max(1,Math.round(naturalHeight*scale));
    out.getContext('2d').drawImage(image,0,0,out.width,out.height);
    const src=out.toDataURL('image/png');
    if (!src.startsWith('data:image/png;base64,') || src.length>16*1024*1024) {
      throw Error('Could not store the normalized image. Try a smaller image.');
    }
    return {src,width:out.width,height:out.height};
  } finally {win.URL.revokeObjectURL(url);}
}


// ---------- Plain text layout ----------
function textObject(doc, board, text, anchor, fontSize, color, id=uid(), wrapWidth=null, style={}) {
  if (typeof text!=='string'||!text.trim()) return null;
  if (text.length>20000) throw Error('Text is too long. Split it into smaller text boxes.');
  fontSize=Math.max(8,Math.min(120,Number(fontSize)||24));
  const c=doc.createElement('canvas').getContext('2d');
  const formatting=textStyle(style);
  c.font=textFontCss(fontSize,formatting);
  const x=Number.isFinite(anchor[0])?anchor[0]:0;
  const y=Number.isFinite(anchor[1])?anchor[1]:0;
  const boxWidth=Math.max(32,Math.min(Number(wrapWidth)||320,20000));
  const maxWidth=boxWidth-2;
  const lines=[];
  const measure=value=>c.measureText(value).width;
  for (const paragraph of text.replace(/\r\n?/g,'\n').replace(/\t/g,'    ').split('\n')) {
    let line='';
    for (const token of paragraph.match(/\s+|\S+/gu)||[]) {
      if (measure(line+token)<=maxWidth) {line+=token;continue;}
      if (/^\s+$/u.test(token)) {if(line)lines.push(line);line='';continue;}
      if (line) {lines.push(line);line='';}
      if (measure(token)<=maxWidth) {line=token;continue;}
      const graphemes=typeof Intl.Segmenter==='function'
        ? [...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(token)].map(x=>x.segment)
        : Array.from(token);
      for (const letter of graphemes) {
        if (measure(letter)>maxWidth) throw Error('Font is too large for this paper width.');
        if (line&&measure(line+letter)>maxWidth) {lines.push(line);line='';}
        line+=letter;
      }
    }
    lines.push(line);
  }
  const width=boxWidth;
  const height=Math.ceil(lines.length*fontSize*1.3);
  if (lines.length>1000) throw Error('Text is too long. Split it into smaller boxes.');
  return {id,tool:'text',color:validHex(color,'#172536'),size:1,text,
    fontSize,...formatting,wrapWidth:boxWidth,lines,points:[[x,y],[x+width,y+height]]};
}

// ---------- Import preparation: all inputs are validated before one commit ----------
const rasterExtensions={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',bmp:'image/bmp',avif:'image/avif'};
const fileExtension=name=>(name||'').split('.').pop().toLowerCase();
function noteTextWithoutBoards(raw) {
  for(const block of blocks(raw).reverse())raw=raw.slice(0,block.from)+raw.slice(block.to);
  return raw.trim();
}
async function recordsFromFiles(files,doc) {
  if(!files.length)throw Error('Choose at least one file.');
  if(files.length>20)throw Error('Import up to 20 files at a time.');
  const records=[];
  for(const file of files) {
    if(file.size>20*1024*1024)throw Error((file.name||'File')+' exceeds 20 MB.');
    const ext=fileExtension(file.name);
    if(rasterTypes.has((file.type||'').toLowerCase())||rasterExtensions[ext]) {
      const blob=rasterTypes.has((file.type||'').toLowerCase())?file:new doc.defaultView.Blob([file],{type:rasterExtensions[ext]});
      records.push({kind:'image',file:blob});continue;
    }
    if(!['txt','md','markdown','json'].includes(ext))throw Error('Unsupported file: '+file.name+'. Use images, TXT, Markdown or Handnote JSON.');
    const text=(await file.text()).replace(/^\uFEFF/,'');
    if(ext==='json') {
      let board;
      try{board=validate(JSON.parse(text));}catch(_){throw Error(file.name+' is not a valid Handnote drawing.');}
      records.push({kind:'board',board});
    } else if(ext==='md'||ext==='markdown') {
      const drawings=blocks(text),plain=noteTextWithoutBoards(text);
      if(plain)records.push({kind:'text',text:plain});
      for(const drawing of drawings)records.push({kind:'board',board:drawing.board});
    } else if(text.trim())records.push({kind:'text',text});
  }
  if(!records.length)throw Error('The selected files contain no importable content.');
  return records;
}
async function prepareImportedObjects(records,board,doc,anchor,textSize,color,formatting={}) {
  const strokes=[];let y=anchor[1],height=board.height;
  const x=anchor[0];
  for(const record of records) {
    let group=[];
    if(record.kind==='image') {
      const image=await rasterizeImage(record.file,doc);
      const ratio=Math.min(1,700/image.width,600/image.height);
      const w=Math.max(1,image.width*ratio),h=Math.max(1,image.height*ratio);
      const left=x;
      group=[{id:uid(),tool:'image',color:'#172536',size:1,src:image.src,points:[[left,y],[left+w,y+h]]}];
    } else if(record.kind==='text') {
      const object=textObject(doc,board,record.text,[x,y],textSize,color,uid(),720,formatting);
      if(object)group=[object];
    } else if(record.kind==='board') {
      const source=validate(clone(record.board)),bounds=strokeBounds(source.strokes);
      if(!bounds)throw Error('The selected Handnote drawing is empty.');
      const w=Math.max(1,bounds.maxX-bounds.minX),h=Math.max(1,bounds.maxY-bounds.minY);
      const ratio=1;
      const left=x;
      group=source.strokes.map(original=>{
        const item=clone(original);item.id=uid();item.size=Math.max(1,item.size*ratio);
        item.points=item.points.map(([px,py])=>[left+(px-bounds.minX)*ratio,y+(py-bounds.minY)*ratio]);
        if(item.tool==='text') {
          item.fontSize*=ratio;
          if(item.fontSize<8)throw Error('This drawing would make text too small. Import a smaller drawing or use wider paper.');
          if(item.wrapWidth!==undefined)item.wrapWidth*=ratio;
        }
        return item;
      });
    } else throw Error('Unsupported import content.');
    if(!group.length)continue;
    const bounds=strokeBounds(group);
    strokes.push(...group);y=bounds.maxY+24;
  }
  if(!strokes.length)throw Error('Nothing to import.');
  validate({...board,height,strokes});
  return {strokes,height};
}
function noteEmbeddedImages(app,file,raw) {
  const cached=app.metadataCache?.getFileCache?.(file)?.embeds;
  const links=cached?cached.map(item=>item.link):[
    ...Array.from(raw.matchAll(/!\[\[([^\]]+)\]\]/g),m=>m[1].split('|')[0]),
    ...Array.from(raw.matchAll(/!\[[^\]]*\]\(<?([^\s)>]+)>?(?:\s+[^)]*)?\)/g),m=>m[1])
  ];
  const images=new Map();
  for(let link of links) {
    if(/^(?:[a-z][\w+.-]*:|\/\/)/i.test(link))continue;
    try{link=decodeURIComponent(link);}catch(_){}
    const found=app.metadataCache?.getFirstLinkpathDest?.(link.split('#')[0],file.path);
    if(found&&rasterExtensions[fileExtension(found.path)])images.set(found.path,found);
  }
  return [...images.values()];
}

// ---------- Obsidian imports ----------

const {
  Plugin,
  Modal,
  Notice,
  MarkdownView,
  MarkdownRenderChild,
  editorInfoField,
  editorLivePreviewField
} = require("obsidian");

const { StateField } = require("@codemirror/state");

const {
  Decoration,
  EditorView,
  WidgetType
} = require("@codemirror/view");

const blank = (height = 600) => ({
  version: 1,
  id: uid(),
  width: 1000,
  height,
  strokes: []
});

// ---------- Rendering ----------

function element(doc, tag, parent, text) {
  const el = doc.createElement(tag);

  if (text !== undefined) el.textContent = text;
  if (parent) parent.appendChild(el);

  return el;
}

function paint(
  canvas,
  board,
  current = null,
  hidden = new Set(),
  themeCanvas = canvas
) {
  const context = canvas.getContext("2d");

  const theme =
    themeCanvas.ownerDocument.defaultView.getComputedStyle(themeCanvas);

  // A freshly created canvas may not have computed CSS yet.
  // Resolve the first paint from its already assigned board appearance.
  const root=themeCanvas.closest(".windie-ink");
  const dark=root?.getAttribute("data-ink-theme")==="dark";
  const readColor=(name,fallback)=>root?.style.getPropertyValue(name).trim()||theme.getPropertyValue(name).trim()||fallback;
  const paperColor=readColor("--ink-paper",dark?"#20242c":"#fffef8");
  const gridColor=readColor("--ink-grid",dark?"#343c49":"#dce5ed");
  const inkColor=readColor("--ink-default",dark?"#edf2fa":"#172536");

  const camera=canvas._inkCamera;
  const left=camera?.x||0,top=camera?.y||0;
  const width=camera?camera.width/camera.scale:board.width;
  const height=camera?camera.height/camera.scale:board.height;
  if(camera)context.setTransform(1,0,0,1,0,0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  if(camera)context.setTransform(camera.ratio*camera.scale,0,0,camera.ratio*camera.scale,
    -left*camera.ratio*camera.scale,-top*camera.ratio*camera.scale);
  context.fillStyle = paperColor;
  context.fillRect(left,top,width,height);

  context.strokeStyle = gridColor;
  context.lineWidth = 0.7;

  const paper=paperSettings(board);
  const step=paper.spacing*Math.pow(2,Math.max(0,Math.ceil(Math.log2(10/(paper.spacing*(camera?.scale||1))))));
  const startX=Math.ceil(left/step)*step,startY=Math.ceil(top/step)*step;
  const right=left+width,bottom=top+height;
  if (paper.pattern==='dots') {
    context.fillStyle=gridColor;
    context.beginPath();
    for (let y=startY;y<bottom;y+=step)
      for (let x=startX;x<right;x+=step) {
        context.moveTo(x+1,y);context.arc(x,y,1,0,Math.PI*2);
      }
    context.fill();
  } else if (paper.pattern!=='none') {
    context.beginPath();
    for (let y=startY;y<bottom;y+=step) {
      context.moveTo(left,y);context.lineTo(right,y);
    }
    if (paper.pattern==='square') for (let x=startX;x<right;x+=step) {
      context.moveTo(x,top);context.lineTo(x,bottom);
    }
    context.stroke();
  }

  const strokes = board.strokes.filter(
    stroke => !hidden.has(stroke.id)
  );

  if (current) strokes.push(current);

  const ordered = [
    ...strokes.filter(stroke => stroke.tool === "image"),
    ...strokes.filter(stroke => stroke.tool === "highlight"),
    ...strokes.filter(stroke => stroke.tool !== "highlight" && stroke.tool !== "image")
  ];

  for (const stroke of ordered) {
    if (stroke.tool === "text") {
      context.save();context.globalAlpha=1;
      context.font=textFontCss(stroke.fontSize,stroke);
      context.textBaseline="top";
      context.fillStyle=stroke.color.toLowerCase()==="#172536"?inkColor:stroke.color;
      stroke.lines.forEach((line,index)=>context.fillText(line,stroke.points[0][0],stroke.points[0][1]+index*stroke.fontSize*1.3));
      context.restore();continue;
    }

    if (stroke.tool === "image") {
      const record=imageRecord(stroke.src,canvas.ownerDocument),[a,b]=stroke.points;
      context.globalAlpha=1;
      if (record.loaded) context.drawImage(record.image,a[0],a[1],b[0]-a[0],b[1]-a[1]);
      else {
        if (!record.error && canvas._inkRepaint) record.listeners.add(canvas._inkRepaint);
        context.save();context.strokeStyle=gridColor;
        context.strokeRect(a[0],a[1],b[0]-a[0],b[1]-a[1]);context.restore();
      }
      continue;
    }

    context.globalAlpha =
      stroke.tool === "highlight" ? 0.28 : 1;

    const color =
      stroke.color.toLowerCase() === "#172536"
        ? inkColor
        : stroke.color;

    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = stroke.size;
    context.lineCap = "round";
    context.lineJoin = "round";

    const points = stroke.points;

    context.beginPath();
    context.arc(
      points[0][0],
      points[0][1],
      stroke.size / 2,
      0,
      Math.PI * 2
    );
    context.fill();

    context.beginPath();
    context.moveTo(...points[0]);

    for (let i = 1; i < points.length; i++) {
      context.lineTo(...points[i]);
    }

    context.stroke();
  }

  context.globalAlpha = 1;
}

// ---------- Views ----------

class InkWidget extends WidgetType {
  constructor(plugin, file, raw) {
    super();

    this.plugin = plugin;
    this.file = file;
    this.raw = raw;
    this.boardId = validate(JSON.parse(raw)).id;
  }

  eq(other) {
    return (
      this.file === other.file &&
      this.raw === other.raw
    );
  }

  toDOM(view) {
    // Use the tab container as a stable session key.
    const tab =
      view.dom.closest(".workspace-leaf") ||
      view.dom;

    const root = this.plugin.mount(
      this.file,
      this.raw,
      view.dom.ownerDocument,
      tab
    );

    root._inkFile = this.file;
    root._inkBoardId = this.boardId;

    return root;
  }

  updateDOM(dom) {
    // A different document or board needs a new view.
    if (
      dom._inkFile !== this.file ||
      dom._inkBoardId !== this.boardId
    ) {
      return false;
    }

    // Same board: update its contents without rebuilding
    // the toolbar, session or pointer handlers.
    const entry = this.plugin.entry(
      this.file,
      this.raw
    );

    this.plugin.notify(entry);

    return true;
  }

  ignoreEvent() {
    return true;
  }

  destroy(dom) {
    dom._inkDispose?.();
  }
}

class InkModal extends Modal {
  constructor(plugin, entry, session) {
    super(plugin.app);
    this.plugin = plugin;
    this.entry = entry;
    this.session = session;
  }

  onOpen() {
    this.modalEl.classList.add("windie-ink-modal");

    this.root = this.plugin.mount(
      this.entry.file,
      JSON.stringify(this.entry.board),
      this.contentEl.ownerDocument,
      this.session,
      true
    );

    this.contentEl.appendChild(this.root);
  }

  onClose() {
    this.root?._inkDispose?.();
    this.contentEl.empty();
  }
}

class InkNoteImportModal extends Modal {
  constructor(plugin,target,session,onImport) {
    super(plugin.app);this.plugin=plugin;this.target=target;this.session=session;this.onImport=onImport;
  }
  onOpen() {
    const doc=this.contentEl.ownerDocument;
    this.abort=new doc.defaultView.AbortController();this.closed=false;this.loadToken=0;
    this.plugin.importModals.add(this);
    this.modalEl.classList.add('windie-ink-import-modal');
    this.contentEl.classList.add('windie-ink-import-dialog');
    this.plugin.applyAppearance(this.contentEl,this.session,doc);
    const on=(el,type,fn)=>el.addEventListener(type,fn,{signal:this.abort.signal});
    element(doc,'h2',this.contentEl,'Import from another note');
    const search=element(doc,'input',this.contentEl);search.type='search';search.placeholder='Search notes…';search.setAttribute('aria-label','Search notes');
    const list=element(doc,'select',this.contentEl);list.size=7;list.setAttribute('aria-label','Source note');
    const kindLabel=element(doc,'label',this.contentEl,'Import content');
    const kind=element(doc,'select',kindLabel);kind.setAttribute('aria-label','Import content');
    for(const [value,label] of [['text','Note text'],['board','Handnote drawing'],['images','Embedded images']]) {
      const option=element(doc,'option',kind,label);option.value=value;
    }
    kind.value='text';
    const details=element(doc,'div',this.contentEl);details.className='windie-ink-import-details';
    const status=element(doc,'p',this.contentEl);status.setAttribute('role','status');
    const actions=element(doc,'div',this.contentEl);actions.className='windie-ink-import-actions';
    const submit=element(doc,'button',actions,'Import');submit.type='button';submit.disabled=true;
    const cancel=element(doc,'button',actions,'Cancel');cancel.type='button';on(cancel,'click',()=>this.close());
    let source=null,raw='',drawings=[],images=[],checks=[],boardList=null,textPreview=null,loading=false,busy=false;
    const ready=()=>{
      const usable=kind.value==='text'?!!textPreview?.value.trim():kind.value==='board'?drawings.length>0:checks.some(item=>item.input.checked);
      submit.disabled=loading||busy||!source||!usable;
    };
    const renderDetails=()=>{
      details.replaceChildren();checks=[];boardList=null;textPreview=null;
      if(!source){ready();return;}
      if(kind.value==='text') {
        textPreview=element(doc,'textarea',details);textPreview.readOnly=true;textPreview.rows=7;
        textPreview.setAttribute('aria-label','Note text preview');textPreview.value=noteTextWithoutBoards(raw);
        element(doc,'p',details,'Imports Markdown as editable text. Handnote blocks are excluded.');
      } else if(kind.value==='board') {
        if(!drawings.length)element(doc,'p',details,'No Handnote drawings in this note.');
        else {
          boardList=element(doc,'select',details);boardList.setAttribute('aria-label','Source drawing');
          drawings.forEach((item,index)=>{const o=element(doc,'option',boardList,'Drawing '+(index+1)+' · '+item.board.strokes.length+' objects');o.value=String(index);});
          boardList.value='0';
          element(doc,'p',details,'Adds an independent copy to this paper. Existing content stays in place.');
        }
      } else {
        if(!images.length)element(doc,'p',details,'No supported local images embedded in this note.');
        for(const file of images) {
          const label=element(doc,'label',details);const input=element(doc,'input',label);input.type='checkbox';input.checked=true;
          element(doc,'span',label,file.path);checks.push({file,input});on(input,'change',ready);
        }
      }
      ready();
    };
    const readSource=async()=>{
      const token=++this.loadToken;source=null;raw='';drawings=[];images=[];loading=true;status.textContent='Loading note…';renderDetails();
      try {
        const file=this.notes.find(file=>file.path===list.value);
        if(!file){status.textContent='No matching notes.';return;}
        let value=null;
        this.app.workspace.iterateAllLeaves(leaf=>{if(value===null&&leaf.view instanceof MarkdownView&&leaf.view.file?.path===file.path)value=leaf.view.editor?.getValue();});
        if(value===null||value===undefined)value=await this.app.vault.cachedRead(file);
        if(this.closed||token!==this.loadToken)return;
        source=file;raw=value;drawings=blocks(raw).map(item=>{
          const live=[...this.plugin.entries].find(entry=>entry.file.path===file.path&&entry.board.id===item.board.id);
          return {board:clone(live?.board||item.board)};
        });images=noteEmbeddedImages(this.app,file,raw);
        status.textContent=file.path;
      } catch(error){if(!this.closed&&token===this.loadToken)status.textContent='Could not read note: '+error.message;}
      finally {if(!this.closed&&token===this.loadToken){loading=false;renderDetails();}}
    };
    this.notes=this.app.vault.getMarkdownFiles().filter(file=>file.path!==this.target.file.path).sort((a,b)=>a.path.localeCompare(b.path));
    const filter=()=>{
      if(busy)return;
      const previous=list.value,query=search.value?.toLowerCase()||'';
      const matching=this.notes.filter(file=>file.path.toLowerCase().includes(query));
      list.replaceChildren();
      for(const file of matching){const option=element(doc,'option',list,file.path);option.value=file.path;}
      list.value=matching.some(file=>file.path===previous)?previous:(matching[0]?.path||'');
      void readSource();
    };
    on(search,'input',filter);on(list,'change',()=>{if(!busy)void readSource();});on(kind,'change',()=>{if(!busy)renderDetails();});
    on(submit,'click',()=>{
      if(submit.disabled)return;
      void (async()=>{
        busy=true;ready();search.disabled=list.disabled=kind.disabled=true;status.textContent='Importing…';
        try {
          let records;
          if(kind.value==='text')records=[{kind:'text',text:textPreview.value}];
          else if(kind.value==='board')records=[{kind:'board',board:clone(drawings[Number(boardList.value)].board)}];
          else {
            records=[];
            for(const item of checks.filter(item=>item.input.checked)) {
              if(this.closed)return;
              if(item.file.stat?.size>20*1024*1024)throw Error(item.file.path+' exceeds 20 MB.');
              const data=await this.app.vault.readBinary(item.file);
              records.push({kind:'image',file:new doc.defaultView.Blob([data],{type:rasterExtensions[fileExtension(item.file.path)]})});
            }
          }
          if(this.closed)return;
          await this.onImport(records,this.abort.signal);
          if(!this.closed)this.close();
        } catch(error){if(!this.closed)status.textContent='Import failed: '+error.message;}
        finally {if(!this.closed){busy=false;search.disabled=list.disabled=kind.disabled=false;ready();}}
      })();
    });
    filter();search.focus();
  }
  onClose() {
    this.closed=true;this.loadToken++;this.abort?.abort();this.plugin.importModals.delete(this);this.contentEl.replaceChildren();
  }
}

// ---------- Plugin ----------

module.exports = class WindieInk extends Plugin {
  onload() {
    this.isUnloaded = false;
    this.docs = new WeakMap();
    this.entries = new Set();
    this.sessions = new WeakMap();
    this.mounts = new Set();
    this.importModals=new Set();this.pendingPickers=new Set();
    this.readingRoots=new WeakMap();this.readingTimers=new Set();this.readingHeights=new Map();

    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, info) => {
        if (!info.file) return;

        const position = editor.getCursor();

        menu.addItem(item =>
          item
            .setTitle("Insert handwriting board")
            .setIcon("pencil")
            .onClick(() => this.insert(editor, position))
        );
      })
    );

    this.addCommand({
      id: "insert-ink",
      name: "Insert handwriting board",
      editorCallback: editor =>
        this.insert(editor, editor.getCursor())
    });

    this.addCommand({
      id: "new-ink-page",
      name: "New handwriting page",
      callback: () => {
        void this.newPage().catch(error =>
          new Notice(String(error), 10000)
        );
      }
    });

    this.registerMarkdownCodeBlockProcessor(LANG, (source, el, ctx) => {
      let file, raw;
      try {
        raw = source.trim();
        validate(JSON.parse(raw));
        file = this.app.vault.getFileByPath(ctx.sourcePath);
        if (!file) throw new Error("Drawing note was not found.");
      } catch (error) {
        el.textContent = "Could not read board: " + error.message;
        return;
      }
      const plugin = this;
      const boardKey=JSON.stringify([file.path,JSON.parse(raw).id]);
      const previousHeight=plugin.readingHeights.get(boardKey);
      if(previousHeight)el.style.minHeight=previousHeight+'px';
      class InkBlock extends MarkdownRenderChild {
        onload() {
          this.stopped = false;
          this.attempts = 0;
          this.hostWindow = el.ownerDocument.defaultView;
          const attach = () => {
            if (this.stopped||plugin.isUnloaded) return;
            let owner = null;
            if (el.isConnected) {
              plugin.app.workspace.iterateAllLeaves(leaf => {
                if (!owner && leaf.view?.containerEl?.contains(el)) owner = leaf;
              });
            }
            if (!owner) {
              if (++this.attempts > 120) {
                el.textContent = "Open this drawing in a note tab to edit it.";
                return;
              }
              this.frame = this.hostWindow.requestAnimationFrame(attach);
              return;
            }
            let cache=plugin.readingRoots.get(owner);
            if(!cache){cache=new Map();plugin.readingRoots.set(owner,cache);}
            let record=cache.get(boardKey);
            if(record&&record.root._inkDisposed){cache.delete(boardKey);record=null;}
            if(record) {
              if(record.timer){clearTimeout(record.timer);plugin.readingTimers.delete(record.timer);record.timer=null;}
              record.child=this;
              this.root=record.root;
            } else {
              this.root=plugin.mount(file,raw,el.ownerDocument,owner);
              record={root:this.root,child:this,timer:null};cache.set(boardKey,record);
            }
            this.record=record;this.cache=cache;
            el.replaceChildren(this.root);
            // Restore immediately after attachment, before the browser paints.
            this.root._inkAttach?.();
            el.style.minHeight='';
          };
          this.frame = this.hostWindow.requestAnimationFrame(attach);
        }
        onunload() {
          this.stopped = true;
          if (this.frame !== undefined) this.hostWindow?.cancelAnimationFrame(this.frame);
          const record=this.record;
          if(!record||record.child!==this)return;
          record.root._inkSuspend?.();
          const height=record.root.getBoundingClientRect().height;
          if(record.root.isConnected&&height>0)plugin.readingHeights.set(boardKey,height);
          if(plugin.isUnloaded){record.root._inkDispose?.();this.cache.delete(boardKey);return;}
          // Markdown can replace its render child after every local save. A short
          // lease lets the next child reuse the same canvas, toolbar and viewport.
          const timer=setTimeout(()=>{
            plugin.readingTimers.delete(timer);
            if(record.child===this){record.root._inkDispose?.();this.cache.delete(boardKey);}
          },200);
          record.timer=timer;plugin.readingTimers.add(timer);
        }
      }
      ctx.addChild(new InkBlock(el));
    });

    const plugin = this;

    function decorations(state) {
      const info = state.field(editorInfoField, false);

      if (
        !info?.file ||
        !state.field(editorLivePreviewField, false)
      ) {
        return Decoration.none;
      }

      return Decoration.set(
        blocks(state.doc.toString()).map(block =>
          Decoration.replace({
            block: true,
            widget: new InkWidget(
              plugin,
              info.file,
              block.raw
            )
          }).range(block.from, block.to)
        ),
        true
      );
    }

    const field = StateField.define({
      create: decorations,
      update: (old, transaction) =>
        decorations(transaction.state),
      provide: value =>
        EditorView.decorations.from(value)
    });

    this.registerEditorExtension([
      field,
      EditorView.atomicRanges.of(view =>
        view.state.field(field)
      )
    ]);

    this.registerEvent(
      this.app.vault.on("modify", file => {
        const entries = this.docs.get(file);

        if (!entries) return;

        void this.app.vault.read(file).then(text => {
          for (const entry of entries.values()) {
            if (entry.saving) continue;

            try {
              const block = findBlock(text, entry.board.id);

              if (entry.awaiting) {
                if (block.raw === entry.awaiting) {
                  entry.awaiting = null;
                  entry.status = "Saved to note";

                  if (!entry.dirty) {
                    try {
                      localStorage.removeItem(
                        this.draftKey(entry)
                      );
                    } catch (_) {}
                  } else {
                    this.draft(entry);
                  }

                  this.notify(entry);
                }

                continue;
              }

              if (entry.dirty) continue;

              if (block.raw !== entry.base) {
                entry.board = block.board;
                entry.base = block.raw;

                entry.histories.forEach(session => {
                  session.undo = [];
                  session.redo = [];
                });

                this.notify(entry);
              }
            } catch (_) {
              // Preserve local data if the block is missing or invalid.
            }
          }
        }).catch(console.error);
      })
    );
  }

  insert(editor, position) {
    editor.replaceRange(
      "\n" + fence(blank()) + "\n\n",
      position
    );

    new Notice(
      "Board inserted. Choose a drawing tool to begin."
    );
  }

  async newPage() {
    const date =
      new Date().toISOString().replace(/[:.]/g, "-");

    const file = await this.app.vault.create(
      "Handwriting page " +
        date +
        "-" +
        uid().slice(-4) +
        ".md",
      "---\nwindie-ink-page: true\n---\n\n" +
        "# Handwriting page\n\n" +
        fence(blank(1400)) +
        "\n"
    );

    await this.app.workspace.getLeaf("tab").openFile(file);
  }

  draftKey(entry) {
    return (
      this.manifest.id +
      ":" +
      entry.file.path +
      ":" +
      entry.board.id
    );
  }

  draft(entry, board = entry.board) {
    try {
      localStorage.setItem(
        this.draftKey(entry),
        JSON.stringify({
          base: entry.awaiting
            ? entry.diskBase
            : entry.base,
          board
        })
      );
    } catch (_) {
      entry.status = "Could not save recovery draft";
    }
  }

  entry(file, raw) {
    const board = validate(JSON.parse(raw));

    let map = this.docs.get(file);

    if (!map) {
      map = new Map();
      this.docs.set(file, map);
    }

    let entry = map.get(board.id);

    if (entry) {
      // Rendering may use an older Markdown snapshot. Never replace canonical
      // data or erase Undo/Redo here. Fresh external changes are handled by
      // the vault modify listener, with dirty/saving checks.
      return entry;
    }

    entry = {
      file,
      board,
      base: raw,
      dirty: false,
      saving: false,
      drawing: 0,
      listeners: new Set(),
      histories: new Set(),
      status: "Note loaded",
      queue: Promise.resolve()
    };

    map.set(board.id, entry);
    this.entries.add(entry);

    try {
      const saved = JSON.parse(
        localStorage.getItem(
          this.draftKey(entry)
        ) || "null"
      );

      if (saved && JSON.stringify(saved.board) !== raw) {
        validate(saved.board);

        if (
          saved.base === raw &&
          saved.board.id === board.id
        ) {
          entry.board = saved.board;
          entry.dirty = true;
          entry.status = "Draft recovered";

          this.schedule(entry);
        } else {
          entry.recovery = saved.board;
          entry.status =
            "A conflicting recovery draft exists - export recovery";
        }
      }
    } catch (_) {}

    return entry;
  }

  session(key, entry) {
    if (key?.inkSession) {
      entry.histories.add(key);
      return key;
    }
    let owner = null;
    const node = key?.dom || key?.containerEl ||
      (typeof key?.closest === "function" ? key : null);
    this.app.workspace.iterateAllLeaves(leaf => {
      if (owner) return;
      const container = leaf.view?.containerEl;
      const tab = container?.closest?.(".workspace-leaf");
      if (key === leaf || key === leaf.view || (node && container &&
        (node === container || node === tab || container.contains(node) || node.contains(container)))) {
        owner = leaf;
      }
    });
    owner = owner || key;
    let map = this.sessions.get(owner) || this.sessions.get(key);
    if (!map) map = new Map();
    this.sessions.set(owner, map);
    this.sessions.set(key, map);
    const boardKey = JSON.stringify([entry.file.path, entry.board.id]);
    let session = map.get(boardKey) || map.get(entry);
    if (!session) {
      let prefs = {};
      try { prefs = JSON.parse(localStorage.getItem(this.uiKey(entry)) || "{}"); } catch (_) {}
      session = {
        inkSession: true,
        tool: ["pointer", "pen", "eraser", "highlight", "text", ...SHAPES].includes(prefs.tool) ? prefs.tool : "pointer",
        shape: SHAPES.includes(prefs.shape) ? prefs.shape : "line",
        color: /^#[0-9a-f]{6}$/i.test(prefs.color || "") ? prefs.color : "#172536",
        size: Number.isFinite(prefs.size) ? Math.max(1, Math.min(12, prefs.size)) : 3,
        appearance: ["light", "dark", "auto", "custom"].includes(prefs.appearance) ? prefs.appearance : "auto",
        customColors: {paper:validHex(prefs.customColors?.paper,"#fffef8"),grid:validHex(prefs.customColors?.grid,"#dce5ed"),interface:validHex(prefs.customColors?.interface,"#ffffff"),accent:validHex(prefs.customColors?.accent,"#2563eb")},
        zoom: Number.isFinite(prefs.zoom)?Math.max(.01,Math.min(16,prefs.zoom)):1,
        viewX:Number.isFinite(prefs.viewX)?prefs.viewX:0,
        viewY:Number.isFinite(prefs.viewY)?prefs.viewY:0,
        textSize: Number.isFinite(prefs.textSize)?Math.max(8,Math.min(120,prefs.textSize)):24,
        textFontFamily:textStyle({fontFamily:prefs.textFontFamily}).fontFamily,
        textBold:prefs.textBold===true,textItalic:prefs.textItalic===true,
        textDraft: prefs.textDraft && typeof prefs.textDraft.text==='string' && prefs.textDraft.text.length<=50000 &&
          Array.isArray(prefs.textDraft.anchor) && prefs.textDraft.anchor.length===2 && prefs.textDraft.anchor.every(Number.isFinite)
          ? prefs.textDraft : null,
        selection: [], colorsOpen: false,
        undo: [], redo: []
      };
      session.edit = session.tool !== "pointer";
    }
    map.set(boardKey, session);
    entry.histories.add(session);
    return session;
  }

  uiKey(entry) {
    const vault = typeof this.app.vault.getName === "function" ? this.app.vault.getName() : "vault";
    return this.manifest.id + ":ui:" + vault + ":" + entry.file.path + ":" + entry.board.id;
  }

  rememberSession(entry, session) {
    const prefs = {};
    for (const name of ["tool", "shape", "color", "size", "appearance", "customColors", "textSize", "textFontFamily", "textBold", "textItalic", "textDraft", "zoom", "viewX", "viewY"]) {
      prefs[name] = session[name];
    }
    try { localStorage.setItem(this.uiKey(entry), JSON.stringify(prefs)); } catch (_) {}
  }

  palette(session, doc) {
    const mode=session.appearance||"auto";
    const dark=mode==="dark"||(mode==="auto"&&doc.body.classList.contains("theme-dark"));
    if (mode!=="custom") return dark ? {
      scheme:"dark",paper:"#20242c",grid:"#343c49",ink:"#edf2fa",panel:"#20242c",toolbar:"#191e26",
      button:"#2b3340",hover:"#3b4759",border:"#465267",text:"#edf2fa",muted:"#a7b4c8",accent:"#7aa7ff",accentText:"#10203c"
    } : {
      scheme:"light",paper:"#fffef8",grid:"#dce5ed",ink:"#172536",panel:"#ffffff",toolbar:"#f3f5f8",
      button:"#ffffff",hover:"#e7edf6",border:"#cbd4e0",text:"#1c293a",muted:"#657389",accent:"#2563eb",accentText:"#ffffff"
    };
    const colors=session.customColors||{};
    const paper=validHex(colors.paper,"#fffef8"),grid=validHex(colors.grid,"#dce5ed");
    const panel=validHex(colors.interface,"#ffffff"),accent=validHex(colors.accent,"#2563eb");
    const text=contrastInk(panel),scheme=text==="#ffffff"?"dark":"light";
    const opposite=scheme==="dark"?"#ffffff":"#000000";
    return {scheme,paper,grid,ink:contrastInk(paper),panel,
      toolbar:mixHex(panel,opposite,.05),button:mixHex(panel,opposite,.04),hover:mixHex(panel,opposite,.14),
      border:mixHex(panel,opposite,.25),text,muted:mixHex(text,panel,.32),accent,accentText:contrastInk(accent)};
  }

  applyAppearance(root, session, doc) {
    const palette=this.palette(session,doc);
    const variables={"--ink-paper":palette.paper,"--ink-grid":palette.grid,"--ink-default":palette.ink,
      "--ink-ui-scheme":palette.scheme,"--ink-ui-panel":palette.panel,"--ink-ui-toolbar":palette.toolbar,
      "--ink-ui-button":palette.button,"--ink-ui-hover":palette.hover,"--ink-ui-border":palette.border,
      "--ink-ui-text":palette.text,"--ink-ui-muted":palette.muted,"--ink-ui-accent":palette.accent,
      "--ink-ui-accent-text":palette.accentText};
    for (const target of [root,root._inkMenu,root._inkPaperMenu,root._inkImportMenu].filter(Boolean)) {
      if (target.getAttribute("data-ink-theme")!==palette.scheme) target.setAttribute("data-ink-theme",palette.scheme);
      target.setAttribute("data-ink-appearance",session.appearance||"auto");
      target.style.colorScheme=palette.scheme;
      for (const [key,value] of Object.entries(variables)) target.style.setProperty(key,value);
    }
    return palette.scheme;
  }

  notify(entry) {
    entry.listeners.forEach(callback => callback());
  }

  commitBoard(entry, board) {
    entry.board = board;
    entry.dirty = true;
    entry.status = "Unsaved changes";
    this.draft(entry);
    this.notify(entry);
    this.schedule(entry);
  }

  change(entry, session, change, record = true) {
    const next = clone(entry.board);
    applyChange(next, change);
    validate(next);
    if (record) {
      session.undo.push(clone(change));
      session.redo = [];
    }
    this.commitBoard(entry, next);
  }

  undo(entry, session, redo = false) {
    const from = redo ? session.redo : session.undo;
    const to = redo ? session.undo : session.redo;
    const change = from[from.length - 1];
    if (!change) return;
    const next = clone(entry.board);
    applyChange(next, redo ? change : inverse(change));
    validate(next);
    from.pop();
    to.push(change);
    this.commitBoard(entry, next);
  }

  schedule(entry) {
    clearTimeout(entry.timer);

    entry.timer = setTimeout(() => {
      entry.queue = entry.queue
        .then(() => this.flush(entry))
        .catch(error => {
          entry.status =
            "Save failed: " + error.message;

          this.draft(entry);
          this.notify(entry);

          new Notice(
            entry.status +
              " - keep the note open; export JSON to preserve your drawing.",
            12000
          );
        });
    }, 450);
  }

  async flush(entry) {
    if (!entry.dirty) return;

    if (entry.drawing) {
      this.schedule(entry);
      return;
    }

    const snapshot = clone(entry.board);
    const next = JSON.stringify(snapshot);
    const base = entry.base;

    entry.saving = true;
    entry.status = "Updating note...";
    this.notify(entry);

    try {
      const views = [];

      this.app.workspace.iterateAllLeaves(leaf => {
        const view = leaf.view;

        if (
          view instanceof MarkdownView &&
          view.file === entry.file &&
          view.getMode() === "source"
        ) {
          views.push(view);
        }
      });

      if (views.length) {
        for (const view of views) {
          patch(
            view.editor.getValue(),
            snapshot.id,
            base,
            snapshot
          );
        }

        if (!entry.awaiting) {
          entry.diskBase = base;
        }

        entry.awaiting = next;
        entry.base = next;

        for (const view of views) {
          const editor = view.editor;
          const block =
            findBlock(editor.getValue(), snapshot.id);

          if (block.raw !== next) {
            editor.replaceRange(
              fence(snapshot),
              editor.offsetToPos(block.from),
              editor.offsetToPos(block.to)
            );
          }
        }

        entry.status =
          "Note updated · Obsidian saves the file automatically";
      } else {
        await this.app.vault.process(
          entry.file,
          text => patch(
            text,
            snapshot.id,
            base,
            snapshot
          )
        );

        entry.base = next;
        entry.status = "Saved to note";
      }

      entry.dirty =
        JSON.stringify(entry.board) !== next;

      if (entry.dirty) {
        this.draft(entry);
        this.schedule(entry);
      } else if (!entry.awaiting) {
        try {
          localStorage.removeItem(
            this.draftKey(entry)
          );
        } catch (_) {}
      }
    } catch (error) {
      entry.base = base;
      throw error;
    } finally {
      entry.saving = false;
      this.notify(entry);
    }
  }

  mount(file, raw, doc, key, expanded = false) {
    const entry = this.entry(file, raw);
    const session = this.session(key, entry);

    const root = element(doc, "section");
    root.className = "windie-ink";
    root.setAttribute("data-handnote-build", "0.9.4-pointer-selection");
    root.tabIndex = 0;
    this.applyAppearance(root, session, doc);

    const toolbar = element(doc, "div", root);
    toolbar.className = "windie-ink-tools";

    const colorsPanel=element(doc,"div");
    colorsPanel.className="windie-ink-colors-panel";
    colorsPanel.hidden=true;

    const status = element(doc, "div", root);
    status.className = "windie-ink-status";
    Object.assign(status.style,{height:'25px',padding:'4px 8px',boxSizing:'border-box',overflow:'hidden',
      whiteSpace:'nowrap',textOverflow:'ellipsis'});

    const viewport=element(doc,'div',root);viewport.className='windie-ink-viewport';
    viewport.setAttribute('aria-label','Paper viewport');
    Object.assign(viewport.style,{height:'min(480px, 60vh)',minHeight:'0',maxHeight:'none',
      overflow:'hidden',scrollbarGutter:'auto',touchAction:'none',contain:'layout paint'});
    const surface=element(doc,'div',viewport);
    surface.className='windie-ink-surface';
    Object.assign(surface.style,{position:'absolute',inset:'0',width:'100%',height:'100%',overflow:'hidden'});
    const sizeSurface = () => {
      const width=viewport.clientWidth||viewport.getBoundingClientRect().width||paperViewWidth(entry.board);
      const height=viewport.clientHeight||Math.min(480,doc.defaultView.innerHeight*.6)||480;
      const ratio=Math.min(2,doc.defaultView.devicePixelRatio||1);
      const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
      if(canvas.width!==w)canvas.width=w;
      if(canvas.height!==h)canvas.height=h;
      canvas._inkCamera={x:session.viewX||0,y:session.viewY||0,
        scale:cameraScale(entry.board,session.zoom||1,width),width,height,ratio};
    };
    const textPanel=element(doc,"div",surface);
    textPanel.className="windie-ink-inline-text";textPanel.hidden=true;
    const textBody=element(doc,'div',textPanel);textBody.className='windie-ink-text-body';
    const textDragEdges=[];
    for(const edge of [
      {left:'-5px',right:'-5px',top:'-5px',height:'4px'},
      {left:'-5px',right:'-5px',bottom:'-5px',height:'4px'},
      {left:'-5px',top:'0',bottom:'0',width:'4px'},
      {right:'-5px',top:'0',bottom:'0',width:'4px'}
    ]){
      const handle=element(doc,'div',textBody);
      handle.title='Drag text';handle.setAttribute('aria-label','Drag text border');
      Object.assign(handle.style,{position:'absolute',background:'var(--ink-ui-accent)',
        opacity:'.45',cursor:'grab',touchAction:'none',zIndex:'2',...edge});
      textDragEdges.push(handle);
    }
    const textInput=element(doc,"textarea",textBody);
    textInput.rows=1;textInput.spellcheck=false;textInput.wrap='soft';
    textInput.setAttribute("aria-label","Text content");
    textInput.placeholder="Type or paste text…";
    const textResize=element(doc,'button',textBody,'↔');textResize.type='button';
    textResize.className='windie-ink-text-resize';textResize.setAttribute('aria-label','Resize text width');
    textResize.title='Drag to resize text width';
    const textControls=element(doc,"div",textPanel);
    textControls.className="windie-ink-text-controls";
    const textFont=element(doc,'select',textControls);
    textFont.setAttribute('aria-label','Text font family');textFont.title='Font family';
    Object.assign(textFont.style,{width:'132px',height:'28px',fontSize:'12px',padding:'0 5px',borderRadius:'5px',boxSizing:'border-box'});
    for(const [name,label,css] of TEXT_FONTS){
      const option=element(doc,'option',textFont,label);option.value=name;option.style.fontFamily=css;
    }
    for(const [property,value] of Object.entries({color:'var(--ink-ui-text)',background:'var(--ink-ui-button)',
      border:'1px solid var(--ink-ui-border)','color-scheme':'var(--ink-ui-scheme)'}))textFont.style.setProperty(property,value,'important');
    const textBold=element(doc,'button',textControls,'B');textBold.type='button';
    textBold.setAttribute('aria-label','Bold text');textBold.setAttribute('aria-pressed','false');textBold.title='Bold (Ctrl+B)';
    Object.assign(textBold.style,{fontWeight:'700',width:'28px',padding:'0'});
    const textItalic=element(doc,'button',textControls,'I');textItalic.type='button';
    textItalic.setAttribute('aria-label','Italic text');textItalic.setAttribute('aria-pressed','false');textItalic.title='Italic (Ctrl+I)';
    Object.assign(textItalic.style,{fontStyle:'italic',width:'28px',padding:'0'});
    const fontLabel=element(doc,"label",textControls,"Size");
    const textSize=element(doc,"input",fontLabel);textSize.type="number";textSize.min="8";textSize.max="120";
    textSize.setAttribute("aria-label","Text font size");
    const textColorLabel=element(doc,"label",textControls,"Color");
    const textColor=element(doc,"input",textColorLabel);textColor.type="color";textColor.setAttribute("aria-label","Text color");
    const textError=element(doc,"div",textControls);textError.className="windie-ink-text-error";
    textInput.title='Click outside to finish · Drag the border to move · Ctrl+Enter or Esc to finish';

    const canvas = element(doc, "canvas", surface);
    Object.assign(canvas.style,{touchAction:'none',width:'100%',height:'100%'});
    canvas.setAttribute(
      "aria-label",
      "Handwriting canvas"
    );

    const controller =
      new doc.defaultView.AbortController();

    const on = (target, type, callback) =>
      target.addEventListener(type, callback, {
        signal: controller.signal
      });

    const button = (text, callback) => {
      const el = element(
        doc,
        "button",
        toolbar,
        text
      );

      el.type = "button";
      on(el, "click", callback);

      return el;
    };

    // Compact controls keep their accessible names and hover tooltips.
    const toolbarIcon = (el, name, paths) => {
      el.textContent = "";
      el.title = name;
      el.setAttribute("aria-label", name);
      el.style.width = "32px";
      el.style.minWidth = "32px";
      el.style.padding = "0";
      const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
      for (const [attribute, value] of Object.entries({
        viewBox: "0 0 24 24", width: "18", height: "18",
        fill: "none", stroke: "currentColor", "stroke-width": "1.8",
        "stroke-linecap": "round", "stroke-linejoin": "round",
        "aria-hidden": "true", focusable: "false"
      })) svg.setAttribute(attribute, value);
      svg.style.pointerEvents = "none";
      for (const d of paths) {
        const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", d);
        svg.appendChild(path);
      }
      el.appendChild(svg);
    };

    let active = null;
    let pointer = null;
    let erased = new Set();
    let disposed = false;
    let lastDraft = 0;
    let lastCanvasPoint = null;
    let pointerDrag = null;
    let textPreview = null;
    let textLock = false;
    let editorGesture=null;
    let textComposing=false;
    let positionEditor=()=>{};
    let commitText = () => true;
    session.selection = session.selection || [];
    const appearanceInputs = new Map();

    const toolButtons = [];
    let themeButton = null;
    let closeImportMenu=()=>{};
    let paperPattern=null,paperSpacing=null;
    let positionPaper=()=>{};
    const updateAppearance = () => {
      const resolved = this.applyAppearance(root, session, doc);
      if (themeButton) {
        themeButton.setAttribute('data-appearance',session.appearance);
        themeButton.title='Paper: '+(session.appearance==='custom'?'custom colors':resolved)+' · change appearance and grid';
      }
      positionPaper();
      const palette=this.palette(session,doc);
      for (const [name,input] of appearanceInputs) input.value=palette[name==="interface"?"panel":name];
    };


    const makeShape = stroke =>
      shapePoints(
        session.tool,
        stroke.points[0],
        stroke.points[stroke.points.length - 1]
      );

    const displayBoard = () => {
      if (pointerDrag?.kind!=="move") return entry.board;
      const ids=new Set(pointerDrag.originals.map(item=>item.stroke.id));
      const moved=new Map(pointerDrag.originals.map(item=>[item.stroke.id,
        shiftedStroke(item.stroke,pointerDrag.dx,pointerDrag.dy)]));
      return {...entry.board,strokes:entry.board.strokes.map(stroke=>ids.has(stroke.id)?moved.get(stroke.id):stroke)};
    };

    const holdText = () => {if(!textLock){entry.drawing++;textLock=true;}};
    const releaseText = () => {if(textLock){entry.drawing=Math.max(0,entry.drawing-1);textLock=false;}};

    const draw = () => {
      if (disposed) return;

      const current =
        active && session.tool !== "eraser"
          ? clone(active)
          : null;

      if (active && current && SHAPES.includes(session.tool)) {
        current.points = makeShape(current);
      }

      const shown=displayBoard();
      sizeSurface();
      const hidden=new Set(erased);
      if (session.textDraft?.original?.id) hidden.add(session.textDraft.original.id);
      paint(canvas, shown, current, hidden);
      positionEditor(shown);
      if(paperPattern)paperPattern.value=paperSettings(entry.board).pattern;
      if(paperSpacing)paperSpacing.value=String(paperSettings(entry.board).spacing);
      if ((session.tool==="pointer"||session.tool==="text")&&!session.textDraft) paintSelection(canvas,shown,session.selection,pointerDrag);

      const selectedCount=session.selection.filter(id=>entry.board.strokes.some(stroke=>stroke.id===id)).length;
      root.setAttribute("data-selection-count",String(selectedCount));
      status.textContent=entry.status+(session.tool==="pointer"
        ? " · "+selectedCount+" selected · Drag to select · Shift-click to add/remove · Delete to remove · Right-drag to pan."
        : "");
      status.title=status.textContent;

      root.classList.toggle(
        "is-editing",
        session.tool !== "pointer"
      );

      root.setAttribute(
        "data-tool",
        session.tool
      );

      toolButtons.forEach(([el, tool]) => {
        el.setAttribute(
          "aria-pressed",
          String(
            tool === "shapes"
              ? SHAPES.includes(session.tool)
              : session.tool === tool
          )
        );
      });

      undo.disabled = Boolean(session.textDraft) || !session.undo.length;
      redo.disabled = Boolean(session.textDraft) || !session.redo.length;
    };

    const finish = () => {
      if (pointer === null) return;


      const oldPointer = pointer;
      pointer = null;

      entry.drawing =
        Math.max(0, entry.drawing - 1);

      if (canvas.hasPointerCapture(oldPointer)) {
        canvas.releasePointerCapture(oldPointer);
      }
      if (viewport.hasPointerCapture(oldPointer)) viewport.releasePointerCapture(oldPointer);

      if (pointerDrag) {
        const gesture=pointerDrag;pointerDrag=null;
        canvas.style.cursor=session.tool==="pointer"?"default":"";
        viewport.style.cursor="";
        if(gesture.kind==="pan"){rememberViewport();persistViewport();}
        if (gesture.kind==="move"&&(gesture.dx!==0||gesture.dy!==0)) {
          const unchanged=gesture.originals.every(item=>{
            const now=entry.board.strokes.find(stroke=>stroke.id===item.stroke.id);
            return now && JSON.stringify(now)===JSON.stringify(item.stroke);
          });
          if (unchanged) this.change(entry,session,{
            remove:gesture.originals,
            add:gesture.originals.map(item=>({index:item.index,stroke:shiftedStroke(item.stroke,gesture.dx,gesture.dy)}))
          });
          else new Notice("Drawing changed in another tab. Move cancelled.",6000);
        }
        draw();return;
      }

      if (session.tool === "eraser") {
        const remove =
          entry.board.strokes.flatMap(
            (stroke, index) =>
              erased.has(stroke.id)
                ? [{
                    stroke: clone(stroke),
                    index
                  }]
                : []
          );

        if (remove.length) {
          this.change(entry, session, {
            remove,
            add: []
          });
        }
      } else if (active) {
        if (SHAPES.includes(session.tool)) {
          active.points = makeShape(active);
        }

        this.change(entry, session, {
          remove: [],
          add: [{
            stroke: active,
            index: entry.board.strokes.length
          }]
        });
      }

      active = null;
      erased = new Set();

      // Keep the selected tool.
      draw();
    };

    const choose = tool => {
      finish();
      if (session.textDraft&&!commitText()) return;
      session.tool = tool;
      canvas.style.cursor = tool==="pointer"?"default":"";
      session.edit = tool !== "pointer";
      this.rememberSession(entry, session);
      draw();
    };

    // Fixed viewport: pan and zoom change only the world camera, never DOM extents.
    let zoomSelect=null,zoomTimer=null,viewFrame=null,attached=false;
    const measuredWidth=()=>viewport.clientWidth||viewport.getBoundingClientRect().width||1000;
    const viewScale=()=>cameraScale(entry.board,session.zoom||1,measuredWidth());
    const persistViewport=()=>{
      try {
        const prefs=JSON.parse(localStorage.getItem(this.uiKey(entry))||'{}');
        for(const key of ['zoom','viewX','viewY'])prefs[key]=session[key];
        localStorage.setItem(this.uiKey(entry),JSON.stringify(prefs));
      } catch(_) {}
    };
    // Session coordinates are authoritative; browser scroll offsets are never a camera.
    const rememberViewport=()=>{};
    const updateZoomLabel=()=>{
      if(!zoomSelect)return;
      const value=String(Math.max(1,Math.round((session.zoom||1)*100)));
      if(![...zoomSelect.children].some(option=>option.value===value)) {
        const option=element(doc,'option',zoomSelect,value+'%');option.value=value;option.setAttribute('data-temporary','true');
      }
      for(const option of [...zoomSelect.children])if(option.getAttribute('data-temporary')==='true'&&option.value!==value)option.remove();
      zoomSelect.value=value;root.setAttribute('data-zoom',value);
    };
    const restoreViewport=()=>{
      if(disposed||!root.isConnected)return;
      attached=true;draw();
    };
    const resizeViewport=()=>{
      if(disposed||!root.isConnected||pointer!==null||editorGesture)return;
      restoreViewport();
    };
    root._inkSuspend=()=>{
      clearTimeout(zoomTimer);zoomTimer=null;persistViewport();attached=false;
    };
    root._inkAttach=()=>{
      if(disposed)return;
      if(viewFrame!==null){doc.defaultView.cancelAnimationFrame(viewFrame);viewFrame=null;}
      restoreViewport();
      const height=root.getBoundingClientRect().height;
      if(root.isConnected&&height>0)this.readingHeights.set(JSON.stringify([entry.file.path,entry.board.id]),height);
    };
    const syncZoomView=()=>{updateZoomLabel();restoreViewport();};
    session.zoomViews=session.zoomViews||new Set();session.zoomViews.add(syncZoomView);
    controller.signal.addEventListener('abort',()=>session.zoomViews.delete(syncZoomView),{once:true});
    const setZoom=(next,anchor=null,fit=false)=>{
      if(editorGesture||!Number.isFinite(next))return;
      finish();
      const width=measuredWidth(),height=viewport.clientHeight||480;
      if(fit){
        const bounds=strokeBounds(entry.board.strokes);
        if(bounds){
          const scale=Math.min(Math.max(1,width-64)/Math.max(1,bounds.maxX-bounds.minX),
            Math.max(1,height-64)/Math.max(1,bounds.maxY-bounds.minY));
          session.zoom=Math.max(.01,Math.min(16,scale*paperViewWidth(entry.board)/width));
          const actual=viewScale();
          session.viewX=(bounds.minX+bounds.maxX)/2-width/(2*actual);
          session.viewY=(bounds.minY+bounds.maxY)/2-height/(2*actual);
        }else{session.zoom=1;session.viewX=0;session.viewY=0;}
      }else{
        const rect=viewport.getBoundingClientRect();
        const local=anchor?[anchor[0]-rect.left,anchor[1]-rect.top]:null;
        zoomCamera(entry.board,session,width,height,next,local);
      }
      updateZoomLabel();draw();persistViewport();
      for(const update of session.zoomViews)if(update!==syncZoomView)update();
    };
    viewport.addEventListener('wheel',event=>{
      if(event.deltaX===0&&event.deltaY===0)return;
      const zoom=event.ctrlKey||event.metaKey;
      if(!zoom&&textPanel.contains(event.target))return;
      event.preventDefault();event.stopPropagation();
      if(pointer!==null||editorGesture)return;
      if(zoom){
        setZoom((session.zoom||1)*Math.exp(-Math.max(-100,Math.min(100,event.deltaY))*.003),[event.clientX,event.clientY]);
      }else{
        const unit=event.deltaMode===1?16:event.deltaMode===2?(viewport.clientHeight||480):1;
        const scale=viewScale();
        session.viewX=(session.viewX||0)+event.deltaX*unit/scale;
        session.viewY=(session.viewY||0)+event.deltaY*unit/scale;
        draw();clearTimeout(zoomTimer);zoomTimer=setTimeout(()=>{zoomTimer=null;persistViewport();},120);
      }
    },{passive:false,signal:controller.signal});
    controller.signal.addEventListener('abort',()=>{clearTimeout(zoomTimer);if(viewFrame!==null)doc.defaultView.cancelAnimationFrame(viewFrame);},{once:true});

    for (const [name, tool] of [
      ["Pointer", "pointer"],
      ["Pen", "pen"],
      ["Eraser", "eraser"],
      ["Highlight", "highlight"],
      ["Text", "text"]
    ]) {
      const el = button(
        name,
        () => choose(tool)
      );

      toolButtons.push([el, tool]);

      if (tool === "pointer") {
        toolbarIcon(el, "Pointer", ["m4 3 7 18 2-8 8-2Z"]);
      } else if (tool === "pen") {
        toolbarIcon(el, "Pen", [
          "m16 3 5 5-12 12-6 1 1-6Z", "m14 5 5 5"
        ]);
      } else if (tool === "highlight") {
        toolbarIcon(el, "Highlight", [
          "m15 3 6 6-9 9-6-6Z", "m6 12-3 6 3 3 6-3", "M3 21h7"
        ]);
      } else if (tool === "text") {
        toolbarIcon(el, "Text", ["M4 5h16", "M12 5v15", "M8 20h8", "M4 5v3", "M20 5v3"]);
      } else if (tool === "eraser") {
        toolbarIcon(el, "Eraser", [
          "m16 3 5 5a2 2 0 0 1 0 3L11 21H6l-4-4a2 2 0 0 1 0-3L13 3a2 2 0 0 1 3 0Z",
          "m8 8 8 8M11 21h11"
        ]);
      }
    }

const shapeButton = button("Line ▾", () => {});

shapeButton.setAttribute("aria-haspopup", "menu");
shapeButton.setAttribute("aria-expanded", "false");

toolButtons.push([shapeButton, "shapes"]);

// Attach to body so the board's overflow cannot clip the menu.
const shapePopup = element(doc, "div", doc.body);

shapePopup.className = "windie-ink-shape-menu";
shapePopup.setAttribute("role", "menu");
shapePopup.hidden = true;

root._inkMenu = shapePopup;

let menuTimer = null;

const hideShapes = () => {
  clearTimeout(menuTimer);
  shapePopup.hidden = true;
  shapeButton.setAttribute("aria-expanded", "false");
};

const showShapes = () => {
  closeImportMenu();
  clearTimeout(menuTimer);

  this.applyAppearance(root,session,doc);

  for (const option of shapePopup.children) {
    option.setAttribute(
      "aria-checked",
      String(option._inkTool === session.tool)
    );
  }

  shapePopup.hidden = false;
  shapePopup.style.visibility = "hidden";

  const anchor = shapeButton.getBoundingClientRect();
  const menu = shapePopup.getBoundingClientRect();
  const viewport = doc.documentElement;

  const maxX = Math.max(
    8,
    viewport.clientWidth - menu.width - 8
  );

  const maxY = Math.max(
    8,
    viewport.clientHeight - menu.height - 8
  );

  shapePopup.style.left =
    Math.max(8, Math.min(anchor.left, maxX)) + "px";

  const below = anchor.bottom + 5;

  const top =
    below + menu.height > viewport.clientHeight - 8
      ? anchor.top - menu.height - 5
      : below;

  shapePopup.style.top =
    Math.max(8, Math.min(top, maxY)) + "px";

  shapePopup.style.visibility = "visible";
  shapeButton.setAttribute("aria-expanded", "true");
};

const laterHide = () => {
  clearTimeout(menuTimer);
  menuTimer = setTimeout(hideShapes, 180);
};

const shapeChoices = [
  ["line", "╱", "Line"],
  ["arrow", "↗", "Arrow"],
  ["rectangle", "□", "Rectangle"],
  ["ellipse", "⬭", "Ellipse"],
  ["circle", "○", "Circle"],
  ["triangle", "△", "Triangle"],
  ["diamond", "◇", "Diamond"]
];

for (const [value, icon, label] of shapeChoices) {
  const option = element(
    doc,
    "button",
    shapePopup,
    icon + "  " + label
  );

  option.type = "button";
  option._inkTool = value;
  option.setAttribute("role", "menuitemradio");

  on(option, "click", () => {
    session.shape = value;
    choose(value);

    shapeButton.textContent = label + " ▾";

    hideShapes();
    root.focus({preventScroll:true});
  });
}

const selectedShape = shapeChoices.find(
  item => item[0] === session.shape
);

if (selectedShape) {
  shapeButton.textContent = selectedShape[2] + " ▾";
}

// Hover opens the menu without changing the active tool.
on(shapeButton, "pointerenter", showShapes);
on(shapeButton, "pointerleave", laterHide);

on(shapePopup, "pointerenter", () => {
  clearTimeout(menuTimer);
});

on(shapePopup, "pointerleave", laterHide);

// Click and keyboard support.
on(shapeButton, "click", () => {
  if (shapePopup.hidden) {
    showShapes();
  } else {
    hideShapes();
  }
});

on(shapeButton, "keydown", event => {
  if (event.key === "ArrowDown") {
    event.preventDefault();
    showShapes();
    shapePopup.firstElementChild?.focus();
  }
});

on(shapePopup, "keydown", event => {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();

    hideShapes();
    shapeButton.focus();
  } else if (
    event.key === "ArrowDown" ||
    event.key === "ArrowUp"
  ) {
    event.preventDefault();

    const options = [...shapePopup.children];
    const index = options.indexOf(doc.activeElement);
    const direction = event.key === "ArrowDown" ? 1 : -1;

    options[
      (index + direction + options.length) % options.length
    ]?.focus();
  }
});

on(doc, "pointerdown", event => {
  if (
    !shapePopup.contains(event.target) &&
    !shapeButton.contains(event.target)
  ) {
    hideShapes();
  }
});

on(doc.defaultView, "resize", hideShapes);

doc.addEventListener("scroll", hideShapes, {
  capture: true,
  signal: controller.signal
});

// Remove the detached menu when the board closes.
controller.signal.addEventListener("abort", () => {
  clearTimeout(menuTimer);
  shapePopup.remove();
  delete root._inkMenu;
}, { once: true });

    const color =
      element(doc, "input", toolbar);

    color.type = "color";
    color.value = session.color;
    color.title = "Ink color";

    on(color, "input", () => {
      session.color = color.value;
      this.rememberSession(entry, session);
    });

    const sizeControl=element(doc,'label',toolbar);
    sizeControl.className='windie-ink-width-control';
    element(doc,'span',sizeControl,'Width');
    const size=element(doc,'input',sizeControl);
    const sizeValue=element(doc,'output',sizeControl,String(session.size));
    sizeValue.setAttribute('aria-live','off');

    size.type = "range";
    size.min = "1";
    size.max = "12";
    size.value = String(session.size);
    size.title = "Stroke width";
    size.setAttribute('aria-label','Stroke width');

    on(size, "input", () => {
      session.size = Number(size.value);
      sizeValue.textContent=String(session.size);
      this.rememberSession(entry, session);
    });

    const zoomControls=element(doc,'div',toolbar);zoomControls.className='windie-ink-zoom-controls';
    const zoomButton=(label,title,fn)=>{const el=element(doc,'button',zoomControls,label);el.type='button';el.title=title;el.setAttribute('aria-label',title);on(el,'click',fn);return el;};
    zoomButton('−','Zoom out',()=>setZoom((session.zoom||1)/1.25));
    zoomSelect=element(doc,'select',zoomControls);zoomSelect.setAttribute('aria-label','Paper zoom');
    for(const value of [1,5,10,25,50,75,100,125,150,200,400,800,1600]){const option=element(doc,'option',zoomSelect,value+'%');option.value=String(value);}
    on(zoomSelect,'change',()=>setZoom(Number(zoomSelect.value)/100));
    zoomButton('+','Zoom in',()=>setZoom((session.zoom||1)*1.25));
    zoomButton('Fit','Fit drawing',()=>setZoom(1,null,true));
    updateZoomLabel();

    const undo = button("↶ Undo", () => {
      if (session.textDraft) return;
      finish();
      this.undo(entry, session);
    });

    const redo = button("↷ Redo", () => {
      if (session.textDraft) return;
      finish();
      this.undo(entry, session, true);
    });
    toolbarIcon(undo, "Undo", ["M3 9h11a6 6 0 0 1 0 12", "m7 5-4 4 4 4"]);
    toolbarIcon(redo, "Redo", ["M21 9H10a6 6 0 0 0 0 12", "m17 5 4 4-4 4"]);
    // One appearance entry point: presets, custom colors and paper patterns.
    const paperPopup=element(doc,'div',doc.body);
    paperPopup.className='windie-ink-paper-menu';paperPopup.hidden=true;
    paperPopup.setAttribute('role','dialog');paperPopup.setAttribute('aria-label','Paper settings');
    root._inkPaperMenu=paperPopup;
    const paperPresets=element(doc,'div',paperPopup);paperPresets.className='windie-ink-paper-presets';
    const presetButtons=new Map();
    const setAppearance=mode=>{
      finish();session.appearance=mode;this.rememberSession(entry,session);
      updateAppearance();draw();
      for(const [name,el] of presetButtons)el.setAttribute('aria-pressed',String(session.appearance===name));
    };
    for(const [name,label] of [['light','Light mode'],['dark','Dark mode'],['custom','Custom colors']]) {
      const el=element(doc,'button',paperPresets,label);el.type='button';
      presetButtons.set(name,el);
      on(el,'click',()=>{
        if(name==='custom')colorsPanel.hidden=false;
        else colorsPanel.hidden=true;
        setAppearance(name);
      });
    }
    paperPopup.appendChild(colorsPanel);
    for (const [name,labelText] of [['paper','Paper'],['grid','Grid'],['interface','Interface'],['accent','Accent']]) {
      const label=element(doc,'label',colorsPanel);
      element(doc,'span',label,labelText);
      const input=element(doc,'input',label);
      input.type='color';input.title=labelText+' color';input.setAttribute('aria-label',labelText+' color');
      appearanceInputs.set(name,input);
      on(input,'input',()=>{
        finish();
        session.customColors=Object.fromEntries([...appearanceInputs].map(([key,el])=>[key,el.value]));
        setAppearance('custom');
      });
    }
    const gridLabel=element(doc,'label',paperPopup,'Grid');
    paperPattern=element(doc,'select',gridLabel);paperPattern.setAttribute('aria-label','Paper grid');
    for(const [value,label] of [['ruled','Ruled lines'],['square','Square grid'],['dots','Dot grid'],['none','Blank paper']]) {
      const option=element(doc,'option',paperPattern,label);option.value=value;
    }
    const spacingLabel=element(doc,'label',paperPopup,'Spacing');
    paperSpacing=element(doc,'select',spacingLabel);paperSpacing.setAttribute('aria-label','Grid spacing');
    const spacings=[...new Set([16,24,32,48,64,paperSettings(entry.board).spacing])].sort((a,b)=>a-b);
    for(const value of spacings){const option=element(doc,'option',paperSpacing,value+' px');option.value=String(value);}
    const changePaper=()=>{
      const after={pattern:paperPattern.value,spacing:Number(paperSpacing.value)};
      finish();if(session.textDraft&&!commitText())return;
      if(JSON.stringify(after)===JSON.stringify(paperSettings(entry.board)))return;
      this.change(entry,session,{remove:[],add:[],paper:{before:entry.board.paper?clone(entry.board.paper):null,after}});
    };
    on(paperPattern,'change',changePaper);on(paperSpacing,'change',changePaper);
    element(doc,'p',paperPopup,'Grid settings are saved with the note. Colors are remembered on this device.');
    const hidePaper=()=>{paperPopup.hidden=true;themeButton?.setAttribute('aria-expanded','false');};
    positionPaper=()=>{
      if(paperPopup.hidden||!themeButton)return;
      const rect=themeButton.getBoundingClientRect();
      const maxWidth=doc.documentElement.clientWidth||1000;
      const maxHeight=doc.documentElement.clientHeight||800;
      const width=Math.min(320,Math.max(160,maxWidth-16));
      const height=paperPopup.getBoundingClientRect().height||280;
      paperPopup.style.width=width+'px';
      paperPopup.style.left=Math.max(8,Math.min(rect.left,maxWidth-width-8))+'px';
      paperPopup.style.top=Math.max(8,Math.min(rect.bottom+6,maxHeight-height-8))+'px';
    };
    const showPaper=()=>{
      closeImportMenu();hideShapes();paperPopup.hidden=false;
      colorsPanel.hidden=session.appearance!=='custom';
      themeButton.setAttribute('aria-expanded','true');
      for(const [name,el] of presetButtons)el.setAttribute('aria-pressed',String(session.appearance===name));
      updateAppearance();positionPaper();
    };
    themeButton=button('Paper ▾',()=>{if(paperPopup.hidden)showPaper();else hidePaper();});
    themeButton.setAttribute('aria-haspopup','dialog');themeButton.setAttribute('aria-expanded','false');
    on(doc,'pointerdown',event=>{if(!paperPopup.contains(event.target)&&!themeButton.contains(event.target))hidePaper();});
    on(paperPopup,'keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();hidePaper();themeButton.focus();}});
    on(themeButton,'keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();showPaper();presetButtons.get('light').focus();}});
    on(shapeButton,'focus',hidePaper);
    on(doc.defaultView,'resize',positionPaper);
    doc.addEventListener('scroll',hidePaper,{capture:true,signal:controller.signal});
    controller.signal.addEventListener('abort',()=>{paperPopup.remove();delete root._inkPaperMenu;},{once:true});

    button("Save", () => {
      finish();
      if(session.textDraft&&!commitText()) return;
      this.schedule(entry);
    });

    if (!expanded) {
      button("Expand", () => {
        finish();
        if (session.textDraft&&!commitText()) return;

        new InkModal(
          this,
          entry,
          session
        ).open();
      });
    }


    const updateTextStyleButtons=()=>{
      for(const control of [textBold,textItalic]){
        const pressed=control.getAttribute('aria-pressed')==='true';
        control.style.setProperty('background',pressed?'var(--ink-ui-accent)':'var(--ink-ui-button)','important');
        control.style.setProperty('color',pressed?'var(--ink-ui-accent-text)':'var(--ink-ui-text)','important');
      }
    };
    const setTextStyleControls=value=>{
      const style=textStyle(value);
      textFont.value=style.fontFamily;
      textBold.setAttribute('aria-pressed',String(style.bold));
      textItalic.setAttribute('aria-pressed',String(style.italic));
      updateTextStyleButtons();
    };
    positionEditor = (shown=entry.board) => {
      const draft=session.textDraft;
      if(!draft)return;
      const scale=viewScale();
      const width=textPreview?.wrapWidth||Math.max(32,draft.wrapWidth||320);
      const height=textPreview?textPreview.points[1][1]-textPreview.points[0][1]:Math.ceil((draft.fontSize||24)*1.3);
      textPanel.style.left=(draft.anchor[0]-(session.viewX||0))*scale+'px';
      textPanel.style.top=(draft.anchor[1]-(session.viewY||0))*scale+'px';
      textPanel.style.width=width+'px';textPanel.style.transform='scale('+scale+')';
      textInput.style.setProperty('font-size',(draft.fontSize||24)+'px','important');textInput.style.setProperty('line-height','1.3','important');
      textInput.style.setProperty('font-family',textFamilyCss(draft.fontFamily),'important');
      textInput.style.setProperty('font-weight',draft.bold?'700':'400','important');
      textInput.style.setProperty('font-style',draft.italic?'italic':'normal','important');
      textInput.style.height=(height+2)+'px';
      textPanel.style.setProperty('--ink-edit-text',validHex(draft.color,session.color)==='#172536'?this.palette(session,doc).ink:draft.color);
      const controlsWidth=Math.max(300,width);
      textControls.style.width=controlsWidth+'px';
      textControls.style.marginLeft='0px';
    };
    const refreshTextPreview = () => {
      const draft=session.textDraft;
      if (!draft) return;
      draft.text=textInput.value;
      draft.fontSize=Math.max(8,Math.min(120,Number(textSize.value)||24));
      draft.color=validHex(textColor.value,session.color);
      Object.assign(draft,textStyle({fontFamily:textFont.value,
        bold:textBold.getAttribute('aria-pressed')==='true',italic:textItalic.getAttribute('aria-pressed')==='true'}));
      session.textSize=draft.fontSize;
      session.textFontFamily=draft.fontFamily;session.textBold=draft.bold;session.textItalic=draft.italic;
      try {
        textPreview=textObject(doc,entry.board,draft.text,draft.anchor,draft.fontSize,draft.color,draft.previewId,draft.wrapWidth,draft);
        if(textPreview){draft.anchor=[...textPreview.points[0]];draft.wrapWidth=textPreview.wrapWidth;}
        textError.textContent='';
      } catch(error) {
        textPreview=null;textError.textContent=error.message;
      }
      this.rememberSession(entry,session);draw();
    };
    const closeText = () => {
      editorGesture=null;session.textDraft=null;textPreview=null;textPanel.hidden=true;
      textInput.value='';textError.textContent='';releaseText();
      this.rememberSession(entry,session);
      if(entry.dirty)this.schedule(entry);
      draw();
    };
    commitText = () => {
      if (!session.textDraft) return true;
      if(textComposing)return false;
      refreshTextPreview();
      const draft=session.textDraft;
      if (!draft.text.trim()) {
        if(draft.original){
          const index=entry.board.strokes.findIndex(s=>s.id===draft.original.id);
          if(index<0||JSON.stringify(entry.board.strokes[index])!==JSON.stringify(draft.original)){
            textError.textContent='Text changed in another tab. Finish editing it there first.';return false;
          }
          this.change(entry,session,{remove:[{index,stroke:clone(draft.original)}],add:[]});
          session.selection=[];
        }
        closeText();return true;
      }
      if (!textPreview) return false;
      try {
        const original=draft.original;
        const index=original ? entry.board.strokes.findIndex(s=>s.id===original.id) : entry.board.strokes.length;
        const now=original ? entry.board.strokes[index] : null;
        if (original && (!now||JSON.stringify(now)!==JSON.stringify(original))) {
          throw Error('Text changed in another tab. Finish editing it there first.');
        }
        if (original && draft.text===original.text && draft.fontSize===original.fontSize && draft.color===original.color && draft.wrapWidth===(original.wrapWidth||original.points[1][0]-original.points[0][0]) &&
          JSON.stringify(textStyle(draft))===JSON.stringify(textStyle(original)) &&
          draft.anchor[0]===original.points[0][0] && draft.anchor[1]===original.points[0][1]) {
          closeText();return true;
        }
        const stroke=clone(textPreview);
        const change={remove:original?[{stroke:clone(original),index}]:[],add:[{stroke,index}],
          minHeight:Math.max(entry.board.height,Math.ceil(stroke.points[1][1]+12))};
        const checked=clone(entry.board);applyChange(checked,change);validate(checked);
        session.selection=[stroke.id];
        session.textDraft=null;textPreview=null;textPanel.hidden=true;textInput.value='';releaseText();
        this.rememberSession(entry,session);this.change(entry,session,change);
        return true;
      } catch(error) {textError.textContent=error.message;return false;}
    };
    const openText = (original,anchor,initial='') => {
      finish();
      if (session.textDraft&&!commitText()) return;
      session.textDraft={previewId:original?.id||uid(),original:original?clone(original):null,
        anchor:original?[...original.points[0]]:[...anchor],
        wrapWidth:original?(original.wrapWidth||original.points[1][0]-original.points[0][0]):320,
        text:original?original.text:initial,
        fontSize:original?original.fontSize:(session.textSize||24),color:original?original.color:session.color,
        ...textStyle(original||{fontFamily:session.textFontFamily,bold:session.textBold,italic:session.textItalic})};
      const draft=session.textDraft;
      session.selection=original?[original.id]:[];
      textPanel.hidden=false;holdText();textInput.value=draft.text;textSize.value=String(draft.fontSize);textColor.value=draft.color;
      setTextStyleControls(draft);
      refreshTextPreview();textInput.focus({preventScroll:true});
      textInput.setSelectionRange?.(textInput.value.length,textInput.value.length);
    };
    const insertText = (value,anchor) => {
      finish();
      if (session.textDraft&&!commitText()) return;
      const stroke=textObject(doc,entry.board,value,anchor,session.textSize||24,session.color,uid(),null,
        {fontFamily:session.textFontFamily,bold:session.textBold,italic:session.textItalic});
      if (!stroke) return;
      session.selection=[stroke.id];
      this.change(entry,session,{remove:[],add:[{stroke,index:entry.board.strokes.length}],
        minHeight:Math.max(entry.board.height,Math.ceil(stroke.points[1][1]+12))});
    };
    const startEditorGesture=(kind,handle,event)=>{
      if(event.button!==0||!session.textDraft)return;
      event.preventDefault();event.stopPropagation();
      const draft=session.textDraft;
      editorGesture={kind,handle,id:event.pointerId,x:event.clientX,y:event.clientY,
        anchor:[...draft.anchor],width:draft.wrapWidth||320};
      handle.setPointerCapture(event.pointerId);
    };
    for(const [handle,kind] of [...textDragEdges.map(handle=>[handle,'move']),[textResize,'resize']]) {
      on(handle,'pointerdown',event=>startEditorGesture(kind,handle,event));
      on(handle,'pointermove',event=>{
        if(!editorGesture||event.pointerId!==editorGesture.id||!session.textDraft)return;
        event.preventDefault();event.stopPropagation();
        const g=editorGesture,draft=session.textDraft;
        const scale=1/viewScale();
        const dx=(event.clientX-g.x)*scale,dy=(event.clientY-g.y)*scale;
        if(g.kind==='move') {
          draft.anchor=[g.anchor[0]+dx,g.anchor[1]+dy];
        } else draft.wrapWidth=Math.max(32,Math.min(g.width+dx,20000));
        refreshTextPreview();
      });
      on(handle,'pointerup',event=>{
        if(!editorGesture||event.pointerId!==editorGesture.id)return;
        const moved=editorGesture.kind==='move';
        editorGesture=null;
        if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);
        if(moved&&commitText())root.focus({preventScroll:true});
      });
      on(handle,'pointercancel',()=>{
        if(!editorGesture||!session.textDraft)return;
        session.textDraft.anchor=editorGesture.anchor;session.textDraft.wrapWidth=editorGesture.width;
        editorGesture=null;refreshTextPreview();
      });
      on(handle,'lostpointercapture',()=>{editorGesture=null;});
    }
    on(textInput,'input',refreshTextPreview);
    on(textInput,'compositionstart',()=>{textComposing=true;});
    on(textInput,'compositionend',()=>{
      textComposing=false;refreshTextPreview();
      if(session.textDraft&&!textPanel.contains(doc.activeElement))commitText();
    });
    on(textSize,'input',refreshTextPreview);
    on(textColor,'input',refreshTextPreview);
    on(textFont,'change',refreshTextPreview);
    for(const control of [textBold,textItalic])on(control,'click',()=>{
      control.setAttribute('aria-pressed',String(control.getAttribute('aria-pressed')!=='true'));
      updateTextStyleButtons();refreshTextPreview();textInput.focus({preventScroll:true});
    });
    doc.addEventListener('pointerdown',event=>{
      if(event.button!==0||!session.textDraft||editorGesture||textPanel.contains(event.target))return;
      commitText();
    },{capture:true,signal:controller.signal});
    on(textPanel,'focusout',event=>{
      if(session.textDraft&&!editorGesture&&event.relatedTarget&&!textPanel.contains(event.relatedTarget))commitText();
    });
    on(textInput,'keydown',event=>{
      if (event.isComposing) return;
      if((event.ctrlKey||event.metaKey)&&['b','i'].includes(event.key.toLowerCase())){
        event.preventDefault();event.stopPropagation();
        (event.key.toLowerCase()==='b'?textBold:textItalic).click();return;
      }
      if (event.key==='Escape') {event.preventDefault();event.stopPropagation();if(!commitText())closeText();root.focus({preventScroll:true});}
      else if ((event.ctrlKey||event.metaKey)&&event.key==='Enter') {
        event.preventDefault();event.stopPropagation();if(commitText())root.focus({preventScroll:true});
      }
    });
    on(textPanel,'keydown',event=>{
      if(event.target===textInput||event.isComposing)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(!commitText())closeText();root.focus({preventScroll:true});}
      else if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();event.stopPropagation();if(commitText())root.focus({preventScroll:true});}
    });
    on(canvas,'dblclick',event=>{
      const target=pickAt(point(event));
      if(target?.tool==='text'){event.preventDefault();event.stopPropagation();openText(target,target.points[0]);}
    });
    if (session.textDraft) {
      const draft=session.textDraft;
      draft.previewId=draft.previewId||draft.original?.id||uid();
      draft.wrapWidth=draft.wrapWidth||draft.original?.wrapWidth||
        (draft.original?draft.original.points[1][0]-draft.original.points[0][0]:320);
      holdText();textPanel.hidden=false;textInput.value=draft.text;
      textSize.value=String(draft.fontSize||session.textSize||24);textColor.value=validHex(draft.color,session.color);
      Object.assign(draft,textStyle(draft));setTextStyleControls(draft);
      refreshTextPreview();
    }

    // ---------- Export controls ----------


    const queueImages = files => {
      finish();
      if(session.textDraft&&!commitText()) return Promise.resolve();
      const anchor=lastCanvasPoint ? [...lastCanvasPoint] : screenToWorld(measuredWidth()/2,(viewport.clientHeight||480)/2,canvas._inkCamera);
      entry.imageQueue=(entry.imageQueue||Promise.resolve()).then(async()=>{
        entry.status='Reading clipboard image...';this.notify(entry);
        const images=[];
        for (const file of files) images.push(await rasterizeImage(file,doc));
        if (this.isUnloaded) return;
        const add=images.map((image,index)=>{
          const ratio=Math.min(1,700/image.width,600/image.height);
          const width=Math.max(1,image.width*ratio),height=Math.max(1,image.height*ratio);
          const x=anchor[0]-width/2+index*20;
          const y=anchor[1]-height/2+index*20;
          return {index:entry.board.strokes.length+index,stroke:{id:uid(),tool:'image',
            color:'#172536',size:1,src:image.src,
            points:[[x,y],[x+width,y+height]]}};
        });
        if (!add.length) return;
        session.selection=add.map(item=>item.stroke.id);
        this.change(entry,session,{remove:[],add});
      }).catch(error=>{
        entry.status='Image paste failed: '+error.message;this.notify(entry);
        new Notice(entry.status,8000);
      });
      return entry.imageQueue;
    };
    on(root,'paste',event=>{
      const target=event.target;
      if (['INPUT','TEXTAREA','SELECT'].includes(target?.tagName)||target?.isContentEditable) return;
      let files=[...Array.from(event.clipboardData?.items||[])]
        .filter(item=>item.kind==='file'&&rasterTypes.has((item.type||'').toLowerCase()))
        .map(item=>item.getAsFile()).filter(Boolean);
      if (!files.length) files=Array.from(event.clipboardData?.files||[])
        .filter(file=>rasterTypes.has((file.type||'').toLowerCase()));
      if (files.length) {
        event.preventDefault();event.stopPropagation();void queueImages(files);return;
      }
      const value=event.clipboardData?.getData?.('text/plain')||'';
      if (value.trim()) {
        event.preventDefault();event.stopPropagation();
        try {insertText(value,lastCanvasPoint||[32,32]);}
        catch(error){new Notice(error.message,8000);}
      }
    });
    // Import copies content into this board; source notes/files are never changed.
    const runImport=async(records,anchor,signal)=>{
      const prepared=await prepareImportedObjects(records,clone(entry.board),doc,anchor,session.textSize||24,session.color,
        {fontFamily:session.textFontFamily,bold:session.textBold,italic:session.textItalic});
      if(this.isUnloaded||signal?.aborted)throw Error('Import cancelled.');
      const add=prepared.strokes.map((stroke,index)=>({stroke,index:entry.board.strokes.length+index}));
      session.selection=add.map(item=>item.stroke.id);
      this.change(entry,session,{remove:[],add,minHeight:Math.max(entry.board.height,prepared.height)});
    };
    const importAnchor=()=>lastCanvasPoint?[...lastCanvasPoint]:screenToWorld(32,32,canvas._inkCamera);
    const importError=error=>{if(!this.isUnloaded){entry.status='Import failed: '+error.message;this.notify(entry);new Notice(entry.status,8000);}};
    const importPopup=element(doc,'div',doc.body);importPopup.className='windie-ink-import-menu';importPopup.hidden=true;
    importPopup.setAttribute('role','menu');importPopup.setAttribute('aria-label','Import source');root._inkImportMenu=importPopup;
    let importButton=null;
    const hideImport=()=>{importPopup.hidden=true;importButton?.setAttribute('aria-expanded','false');};
    closeImportMenu=hideImport;
    const placeImport=()=>{
      if(importPopup.hidden||!importButton)return;
      const rect=importButton.getBoundingClientRect(),w=230;
      importPopup.style.left=Math.max(8,Math.min(rect.left,doc.documentElement.clientWidth-w-8))+'px';
      importPopup.style.top=Math.max(8,Math.min(rect.bottom+6,doc.documentElement.clientHeight-(importPopup.getBoundingClientRect().height||100)-8))+'px';
    };
    const openImport=()=>{hideShapes();hidePaper();importPopup.hidden=false;importButton.setAttribute('aria-expanded','true');this.applyAppearance(root,session,doc);placeImport();};
    const importOption=(label,fn)=>{const el=element(doc,'button',importPopup,label);el.type='button';el.setAttribute('role','menuitem');on(el,'click',fn);return el;};
    importOption('From computer…',()=>{
      hideImport();finish();if(session.textDraft&&!commitText())return;
      const anchor=importAnchor();
      for(const cancel of [...this.pendingPickers])cancel();
      const input=element(doc,'input',doc.body);input.type='file';input.multiple=true;input.hidden=true;
      input.accept='.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.txt,.md,.markdown,.json';
      input.setAttribute('aria-label','Import files');
      const pickerAbort=new doc.defaultView.AbortController();
      const cleanup=()=>{pickerAbort.abort();input.remove();this.pendingPickers.delete(cleanup);};
      this.pendingPickers.add(cleanup);
      input.addEventListener('change',()=>{
        const files=Array.from(input.files||[]);cleanup();if(!files.length)return;
        void recordsFromFiles(files,doc).then(records=>runImport(records,anchor)).catch(importError);
      },{once:true,signal:pickerAbort.signal});
      input.addEventListener('cancel',cleanup,{once:true,signal:pickerAbort.signal});
      input.click();
    });
    importOption('From another note…',()=>{
      hideImport();finish();if(session.textDraft&&!commitText())return;
      const anchor=importAnchor();
      new InkNoteImportModal(this,entry,session,(records,signal)=>runImport(records,anchor,signal)).open();
    });
    importButton=button('Import ▾',openImport);importButton.setAttribute('aria-haspopup','menu');importButton.setAttribute('aria-expanded','false');
    on(importButton,'pointerenter',openImport);
    let importTimer=null;
    const delayImport=()=>{clearTimeout(importTimer);importTimer=setTimeout(()=>{if(!importPopup.contains(doc.activeElement))hideImport();},220);};
    on(importButton,'pointerleave',delayImport);on(importPopup,'pointerenter',()=>clearTimeout(importTimer));on(importPopup,'pointerleave',delayImport);
    on(importButton,'keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();openImport();importPopup.firstElementChild.focus();}});
    on(importPopup,'keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();hideImport();importButton.focus();}
      else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        event.preventDefault();const items=[...importPopup.children],index=items.indexOf(doc.activeElement);
        items[(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
      }
    });
    on(doc,'pointerdown',event=>{if(!importPopup.contains(event.target)&&!importButton.contains(event.target))hideImport();});
    on(themeButton,'pointerenter',hideImport);on(shapeButton,'pointerenter',hideImport);
    on(doc.defaultView,'resize',placeImport);doc.addEventListener('scroll',hideImport,{capture:true,signal:controller.signal});
    controller.signal.addEventListener('abort',()=>{clearTimeout(importTimer);importPopup.remove();delete root._inkImportMenu;},{once:true});

    const format =
      element(doc, "select", toolbar);

    format.title = "Export format";

    format.setAttribute(
      "aria-label",
      "Export format"
    );

    for (const [value, label] of [
      ["png", "PNG image"],
      ["svg", "SVG vector"],
      ["jpeg", "JPEG image"],
      ["json", "JSON editable"]
    ]) {
      const option =
        element(doc, "option", format, label);

      option.value = value;
    }

    const download = (blob, extension) => {
      const url =
        doc.defaultView.URL.createObjectURL(blob);

      const link =
        element(doc, "a", doc.body);

      link.href = url;
      link.download =
        (entry.file.basename || "drawing") +
        "-" +
        entry.board.id.slice(-6) +
        "." +
        extension;

      link.click();
      link.remove();

      setTimeout(() => {
        doc.defaultView.URL.revokeObjectURL(url);
      }, 1500);
    };

    const exportImage = async () => {
      finish();
      if(session.textDraft&&!commitText()) throw Error('Finish editing the text before exporting.');

      const kind = format.value;
      let board = clone(entry.board);

      if (kind === "json") {
        download(
          new doc.defaultView.Blob(
            [JSON.stringify(board, null, 2)],
            { type: "application/json" }
          ),
          "json"
        );

        return;
      }

      board=boardForExport(board);
      if (kind === "svg") {
        const theme =
          doc.defaultView.getComputedStyle(canvas);

        const colors = {
          paper:
            theme.getPropertyValue("--ink-paper").trim() ||
            "#fffef8",
          grid:
            theme.getPropertyValue("--ink-grid").trim() ||
            "#dce5ed",
          ink:
            theme.getPropertyValue("--ink-default").trim() ||
            "#172536"
        };

        download(
          new doc.defaultView.Blob(
            [svgText(board, colors)],
            { type: "image/svg+xml" }
          ),
          "svg"
        );

        return;
      }

      await Promise.all(board.strokes.filter(stroke=>stroke.tool==='image')
        .map(stroke=>imageRecord(stroke.src,doc).ready));

      const output =
        doc.createElement("canvas");

      const scale = Math.min(
        2,
        16000/Math.max(board.width,board.height),
        Math.sqrt(
          16000000 / (board.width * board.height)
        )
      );

      output.width =
        Math.max(1,Math.round(board.width * scale));

      output.height =
        Math.max(1,Math.round(board.height * scale));

      output.getContext("2d").scale(
        output.width / board.width,
        output.height / board.height
      );

      paint(
        output,
        board,
        null,
        new Set(),
        canvas
      );

      const mime =
        kind === "jpeg"
          ? "image/jpeg"
          : "image/png";

      const blob = await new Promise(
        (resolve, reject) => {
          output.toBlob(value => {
            if (value) {
              resolve(value);
            } else {
              reject(
                Error("Could not export image.")
              );
            }
          }, mime, 0.94);
        }
      );

      download(
        blob,
        kind === "jpeg" ? "jpg" : "png"
      );
    };

    const exportButton=button("Export", () => {
      void exportImage().catch(error => {
        new Notice(error.message, 8000);
      });
    });

    if (entry.recovery) {
      button("Export recovery", () => {
        download(
          new doc.defaultView.Blob(
            [
              JSON.stringify(
                entry.recovery,
                null,
                2
              )
            ],
            { type: "application/json" }
          ),
          "recovery.json"
        );
      });
    }

    // Two compact rows use the full width; narrow panels scroll instead of adding rows.
    const remainingControls=[...toolbar.children];
    Object.assign(toolbar.style,{display:'grid',gridTemplateColumns:'minmax(0, 1fr)',
      gridTemplateRows:'30px 30px',alignItems:'stretch',gap:'4px',padding:'6px',
      overflowX:'auto',overflowY:'hidden',boxSizing:'border-box'});
    const toolbarRow=columns=>{
      const row=element(doc,'div',toolbar);
      Object.assign(row.style,{display:'grid',gridTemplateColumns:columns,alignItems:'stretch',
        gap:'5px',height:'30px',minWidth:'540px'});
      return row;
    };
    const toolbarGroup=(row,label,controls)=>{
      const group=element(doc,'div',row);
      group.setAttribute('role','group');group.setAttribute('aria-label',label);
      Object.assign(group.style,{display:'flex',alignItems:'center',gap:'3px',flexWrap:'nowrap',
        padding:'1px',border:'1px solid var(--ink-ui-border)',borderRadius:'6px',
        minWidth:'0',maxWidth:'100%',height:'30px',boxSizing:'border-box'});
      for(const control of controls)group.appendChild(control);
      return group;
    };
    const primaryRow=toolbarRow('minmax(210px, 1fr) 59px minmax(145px, .8fr)');
    const secondaryRow=toolbarRow('minmax(220px, 1fr) minmax(200px, 1fr) minmax(100px, .5fr)');
    const drawingGroup=toolbarGroup(primaryRow,'Drawing tools',toolButtons.map(([el])=>el));
    Object.assign(drawingGroup.style,{display:'grid',gridTemplateColumns:'repeat(5, minmax(24px, 1fr)) minmax(65px, 1.6fr)'});
    const historyGroup=toolbarGroup(primaryRow,'Undo and redo',[undo,redo]);
    Object.assign(historyGroup.style,{display:'grid',gridTemplateColumns:'1fr 1fr'});
    const inkGroup=toolbarGroup(primaryRow,'Ink color and width',[color,sizeControl]);
    Object.assign(inkGroup.style,{display:'grid',gridTemplateColumns:'26px minmax(0, 1fr)'});
    const viewGroup=toolbarGroup(secondaryRow,'Zoom and paper',[zoomControls,themeButton]);
    Object.assign(viewGroup.style,{display:'grid',gridTemplateColumns:'minmax(0, 1fr) minmax(54px, .42fr)'});
    const fileGroup=toolbarGroup(secondaryRow,'Import and export',[importButton,format,exportButton]);
    Object.assign(fileGroup.style,{display:'grid',gridTemplateColumns:'minmax(58px, .9fr) minmax(58px, 1fr) minmax(48px, .8fr)'});
    const otherControls=remainingControls.filter(control=>control.parentElement===toolbar);
    if(otherControls.length){
      const actionGroup=toolbarGroup(secondaryRow,'Save and expand',otherControls);
      Object.assign(actionGroup.style,{display:'grid',gridTemplateColumns:'repeat('+otherControls.length+', minmax(0, 1fr))'});
    }
    const compactControls=[...toolButtons.map(([el])=>el),undo,redo,themeButton,importButton,format,exportButton,
      ...otherControls,...zoomControls.children];
    for(const control of compactControls){
      Object.assign(control.style,{height:'26px',minHeight:'26px',minWidth:'0',width:'100%',maxWidth:'none',
        padding:control.querySelector?.('svg')?'0':'0 5px',fontSize:'12px',boxSizing:'border-box',
        overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'});
      if(!control.title)control.title=control.getAttribute('aria-label')||control.textContent;
    }
    Object.assign(zoomControls.style,{display:'grid',gridTemplateColumns:'24px minmax(45px, 1fr) 24px 26px',
      gap:'3px',height:'26px',minWidth:'0'});
    Object.assign(color.style,{width:'26px',height:'26px',padding:'1px',boxSizing:'border-box'});
    Object.assign(sizeControl.style,{height:'26px',width:'100%',minWidth:'0',margin:'0',gap:'4px'});
    size.style.setProperty('width','100%','important');
    Object.assign(size.style,{minWidth:'20px',flex:'1 1 0'});
    Object.assign(sizeValue.style,{height:'26px',minWidth:'14px'});
    for(const option of format.children)option.textContent={png:'PNG',svg:'SVG',jpeg:'JPEG',json:'JSON'}[option.value]||option.textContent;
    canvas.style.cursor=session.tool==='pointer'?'default':'';

    // ---------- Pointer input ----------

    const startPan = event => {
      if(pointer!==null||editorGesture)return;
      if(session.textDraft&&!commitText())return;
      event.preventDefault();event.stopPropagation();
      rememberViewport();root.focus({preventScroll:true});
      pointer=event.pointerId;entry.drawing++;
      pointerDrag={kind:'pan',clientX:event.clientX,clientY:event.clientY,
        viewX:session.viewX||0,viewY:session.viewY||0,scale:viewScale()};
      canvas.style.cursor='grabbing';viewport.style.cursor='grabbing';
      viewport.setPointerCapture(pointer);
    };
    const updatePan = event => {
      const gesture=pointerDrag;
      if(gesture?.kind!=='pan'||event.pointerId!==pointer)return;
      event.preventDefault();
      session.viewX=gesture.viewX-(event.clientX-gesture.clientX)/gesture.scale;
      session.viewY=gesture.viewY-(event.clientY-gesture.clientY)/gesture.scale;
      draw();
    };
    on(viewport,'pointerdown',event=>{
      if(event.button===2||event.button===1)startPan(event);
    });
    on(viewport,'contextmenu',event=>{event.preventDefault();event.stopPropagation();});
    on(viewport,'pointermove',updatePan);
    on(viewport,'pointerup',event=>{if(pointerDrag?.kind==='pan'&&event.pointerId===pointer){updatePan(event);finish();}});
    on(viewport,'pointercancel',()=>{if(pointerDrag?.kind==='pan')finish();});
    on(viewport,'lostpointercapture',()=>{if(pointerDrag?.kind==='pan')finish();});

    const point = event => {
      const rect=canvas.getBoundingClientRect();
      const camera=canvas._inkCamera;
      return screenToWorld((event.clientX-rect.left)*camera.width/(rect.width||1),
        (event.clientY-rect.top)*camera.height/(rect.height||1),camera);
    };
    const pickAt=position=>pickStroke(entry.board,position,8/viewScale());

    const updatePointer = position => {
      if (!pointerDrag) return;
      pointerDrag.end=position;
      if (pointerDrag.kind==="move") {
        pointerDrag.dx=position[0]-pointerDrag.start[0];
        pointerDrag.dy=position[1]-pointerDrag.start[1];
      } else if (pointerDrag.kind==="marquee") {
        const a=pointerDrag.start,b=position;
        if(Math.hypot(b[0]-a[0],b[1]-a[1])*viewScale()<3){
          session.selection=[...pointerDrag.initial];draw();return;
        }
        const box={minX:Math.min(a[0],b[0]),minY:Math.min(a[1],b[1]),maxX:Math.max(a[0],b[0]),maxY:Math.max(a[1],b[1])};
        const chosen=entry.board.strokes.filter(stroke=>{
          const bounds=strokeBounds([stroke]);
          return bounds.maxX>=box.minX && bounds.minX<=box.maxX && bounds.maxY>=box.minY && bounds.minY<=box.maxY;
        }).map(stroke=>stroke.id);
        session.selection=[...new Set([...pointerDrag.initial,...chosen])];
      }
      draw();
    };
    const cancelPointer = () => {
      if (!pointerDrag) return;
      const gesture=pointerDrag;pointerDrag=null;
      if (gesture.kind==="marquee") session.selection=gesture.initial;
      if (gesture.kind==='pan') {
        session.viewX=gesture.viewX;session.viewY=gesture.viewY;persistViewport();
      }
      const old=pointer;pointer=null;
      entry.drawing=Math.max(0,entry.drawing-1);
      if (old!==null && canvas.hasPointerCapture(old)) canvas.releasePointerCapture(old);
      if (old!==null && viewport.hasPointerCapture(old)) viewport.releasePointerCapture(old);
      viewport.style.cursor='';canvas.style.cursor=session.tool==='pointer'?'default':'';draw();
    };

    const sample = event => {
      if (pointerDrag) { updatePointer(point(event)); return; }

      const position = point(event);

      if (session.tool === "eraser") {
        entry.board.strokes.forEach(stroke => {
          if (hit(stroke, position, 14/viewScale())) {
            erased.add(stroke.id);
          }
        });
      } else {
        active.points.push(position);
      }

      if (
        active &&
        Date.now() - lastDraft > 700
      ) {
        const draft = clone(entry.board);

        if (session.tool === "eraser") {
          draft.strokes =
            draft.strokes.filter(
              stroke => !erased.has(stroke.id)
            );
        } else {
          draft.strokes.push(clone(active));
        }

        this.draft(entry, draft);
        lastDraft = Date.now();
      }

      draw();
    };

    // Hovering does not change the selected tool.

    on(canvas, "pointerdown", event => {
      lastCanvasPoint = point(event);
      if (
        pointer !== null ||
        event.button !== 0 ||
        event.pointerType === "touch"
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      rememberViewport();
      root.focus({preventScroll:true});

      if(session.textDraft&&!commitText()) return;
      if(session.tool==='text') {
        const position=point(event),target=pickAt(position);
        if(target?.tool!=='text'){openText(null,position);return;}
      }

      pointer = event.pointerId;
      entry.drawing++;

      if (session.tool==="pointer"||session.tool==="text") {
        const start=point(event),hitStroke=pickAt(start);
        const existing=new Set(session.selection.filter(id=>entry.board.strokes.some(stroke=>stroke.id===id)));
        if (hitStroke) {
          if (event.shiftKey) {
            if (existing.has(hitStroke.id)) existing.delete(hitStroke.id);else existing.add(hitStroke.id);
          } else if (!existing.has(hitStroke.id)) { existing.clear();existing.add(hitStroke.id); }
          session.selection=[...existing];
          const originals=entry.board.strokes.flatMap((stroke,index)=>existing.has(stroke.id)?[{stroke:clone(stroke),index}]:[]);
          pointerDrag={kind:existing.has(hitStroke.id)?"move":"select",start,end:start,
            originals,bounds:strokeBounds(originals.map(item=>item.stroke)),dx:0,dy:0};
          canvas.style.cursor=pointerDrag.kind==="move"?"grabbing":"default";
        } else {
          const initial=event.shiftKey?[...existing]:[];
          session.selection=initial;
          pointerDrag={kind:"marquee",start,end:start,initial};
          canvas.style.cursor="crosshair";
        }
        canvas.setPointerCapture(pointer);draw();return;
      }

      active = {
        id: uid(),
        tool:
          session.tool === "eraser"
            ? "pen"
            : session.tool,
        color: session.color,
        size:
          session.tool === "highlight"
            ? session.size * 4
            : session.size,
        points: [point(event)]
      };

      canvas.setPointerCapture(pointer);
      sample(event);
    });

    on(canvas, "pointermove", event => {
      lastCanvasPoint = point(event);
      if (event.pointerId === pointer) {
        sample(event);
      } else if ((session.tool==="pointer"||session.tool==="text") && pointer===null) {
        const target=pickAt(point(event));
        canvas.style.cursor=event.shiftKey?'crosshair':target&&(session.tool==='pointer'||target.tool==='text')?'move':session.tool==='text'?'text':'default';
      }
    });

    on(canvas, "pointerup", event => {
      if (event.pointerId === pointer) {
        sample(event);
        finish();
      }
    });

    on(canvas, "pointercancel", () => { if (pointerDrag) cancelPointer(); else finish(); });

    on(canvas, "lostpointercapture", () => {
      if (pointer !== null) finish();
    });

    on(root, "keydown", event => {
      if(['INPUT','TEXTAREA','SELECT'].includes(event.target?.tagName)||event.target?.isContentEditable) return;
      if((event.ctrlKey||event.metaKey)&&['+','=','-','0'].includes(event.key)){
        event.preventDefault();event.stopPropagation();
        setZoom(event.key==='0'?1:(session.zoom||1)*(event.key==='-'?.8:1.25),null,event.key==='0');return;
      }
      if(session.textDraft) return;
      if (session.selection.length && ['Delete','Backspace'].includes(event.key) &&
        !['INPUT','TEXTAREA','SELECT'].includes(event.target?.tagName)) {
        finish();
        const selected=new Set(session.selection);
        const remove=entry.board.strokes.flatMap((stroke,index)=>selected.has(stroke.id)?[{stroke:clone(stroke),index}]:[]);
        if (remove.length) {
          event.preventDefault();event.stopPropagation();
          session.selection=[];this.change(entry,session,{remove,add:[]});
        }
        return;
      }

      if (event.key==="Escape" && pointerDrag) { event.preventDefault();event.stopPropagation();cancelPointer();return; }
      if (
        !(event.ctrlKey || event.metaKey)
      ) {
        return;
      }

      const key = event.key.toLowerCase();

      if (key === "z" || key === "y") {
        event.preventDefault();
        event.stopPropagation();

        finish();

        this.undo(
          entry,
          session,
          event.shiftKey || key === "y"
        );
      }
    });

    on(doc.defaultView, "blur", finish);
    on(doc.defaultView,'resize',resizeViewport);
    if(doc.defaultView.ResizeObserver){
      const sizeObserver=new doc.defaultView.ResizeObserver(resizeViewport);sizeObserver.observe(viewport);
      controller.signal.addEventListener('abort',()=>sizeObserver.disconnect(),{once:true});
    }

    canvas._inkRepaint = draw;
    entry.listeners.add(draw);
    updateAppearance();
    draw();
    viewFrame=doc.defaultView.requestAnimationFrame(()=>{viewFrame=null;root._inkAttach?.();});

    const themeObserver =
      new doc.defaultView.MutationObserver(() => {
        // Manual appearance never follows app class mutations.
        if (session.appearance !== "auto") return;
        const next = doc.body.classList.contains("theme-dark") ? "dark" : "light";
        if (root.getAttribute("data-ink-theme") !== next) {
          updateAppearance();
          draw();
        }
      });

    themeObserver.observe(doc.body, {
      attributes: true,
      attributeFilter: ["class"]
    });

    this.mounts.add(root);

    root._inkDispose = () => {
      if (disposed) return;

      root._inkSuspend?.();
      finish();
      disposed = true;root._inkDisposed=true;

      themeObserver.disconnect();
      controller.abort();
      if(session.textDraft)this.rememberSession(entry,session);
      releaseText();
      canvas._inkRepaint = null;
      const cache=imageCaches.get(doc);
      if (cache) for (const record of cache.values()) record.listeners.delete(draw);

      entry.listeners.delete(draw);
      this.mounts.delete(root);
    };

    return root;
  }

  onunload() {
    this.isUnloaded = true;
    for(const timer of this.readingTimers||[])clearTimeout(timer);
    this.readingTimers?.clear();this.readingRoots=new WeakMap();this.readingHeights?.clear();
    for(const cancel of [...(this.pendingPickers||[])])cancel();
    for(const modal of [...(this.importModals||[])])modal.close();
    for (const root of [...(this.mounts || [])]) {
      root._inkDispose?.();
    }

    for (const entry of this.entries || []) {
      clearTimeout(entry.timer);

      if (entry.dirty) {
        this.draft(entry);
      }
    }
  }
};
