export type ArtworkDieline = {
  width: number;
  height: number;
  unit?: 'mm';
  guideSrc?: string;
  /** Optional normalized padding fraction of inner UV surface inside a bleed-padded panel dieline frame. */
  padFracX?: number;
  padFracY?: number;
};
export type ArtworkTransform = { x: number; y: number; width: number; height: number };
export type ArtworkHandle = 'nw'|'n'|'ne'|'e'|'se'|'s'|'sw'|'w';
/**
 * Rectangular print areas supplied by the product dielines (width × height,
 * in millimetres). The model id is the stable catalog id, so artwork keeps
 * the same frame when a user switches between tools or reloads the studio.
 */
export const ARTWORK_DIELINES: Readonly<Partial<Record<string, ArtworkDieline>>> = {
  // Cans
  'can-180': { width: 170, height: 107, unit: 'mm' },
  'can-250-short': { width: 216, height: 90, unit: 'mm' },
  'can-250-slim': { width: 177, height: 131, unit: 'mm' },
  'can-320': { width: 192, height: 143, unit: 'mm' },
  'can-mango': { width: 216, height: 114, unit: 'mm' },
  'can-500': { width: 216, height: 166, unit: 'mm' },

  // PET bottles
  'pet-320-full-nata': { width: 206, height: 125, unit: 'mm' },
  'pet-nata-watermelon': { width: 195, height: 50, unit: 'mm' },
  'pet-aloe': { width: 220, height: 77, unit: 'mm' },
  'pet-500-full-label': { width: 220, height: 153, unit: 'mm' },
  'pet-1000-juice': { width: 268, height: 217, unit: 'mm' },
  'pet-1000-short-juice': { width: 296, height: 190, unit: 'mm' },
  'pet-1500-short-label': { width: 296, height: 97, unit: 'mm' },
  'pet-1500-juice': { width: 296, height: 257, unit: 'mm' },
  'pet-325-juice': { width: 192, height: 158, unit: 'mm' },
  'pet-330-energy': { width: 183, height: 77, unit: 'mm' },
  'pet-350-juice': { width: 206, height: 132, unit: 'mm' },

  // Glass bottles with rectangular label areas
  'glass-300-milk': { width: 193, height: 84, unit: 'mm' },
  'glass-280-latte': { width: 211, height: 156, unit: 'mm' },
  'glass-280-short-latte': { width: 211, height: 143, unit: 'mm' },

  // Special glass shapes keep the rectangular print frame and add the
  // supplied magenta dieline as a non-exported alignment guide.
  'basil-strawberry': { width: 164, height: 108, unit: 'mm', guideSrc: '/assets/dielines/glass-290-screwcap.svg' },
  'glass-290-chia': { width: 164, height: 108, unit: 'mm', guideSrc: '/assets/dielines/glass-290-screwcap.svg' },
  'glass-290-milk': { width: 164, height: 108, unit: 'mm', guideSrc: '/assets/dielines/glass-290-screwcap.svg' },
  'glass-290-pullcap-basil': { width: 169, height: 97.5, unit: 'mm', guideSrc: '/assets/dielines/glass-290-pullcap.svg' },
  'glass-290-pullcap-chia': { width: 169, height: 97.5, unit: 'mm', guideSrc: '/assets/dielines/glass-290-pullcap.svg' },
  'glass-290-pullcap-milk': { width: 169, height: 97.5, unit: 'mm', guideSrc: '/assets/dielines/glass-290-pullcap.svg' },
  'glass-485-milk': { width: 166, height: 83, unit: 'mm', guideSrc: '/assets/dielines/glass-485.svg' },

  // PP bottles
  'pp-500': { width: 210, height: 185, unit: 'mm' },
  'pp-1000': { width: 300, height: 182, unit: 'mm' },
  'pp-1000-2': { width: 272, height: 237, unit: 'mm' },
  'pp-1250': { width: 300, height: 227, unit: 'mm' },
  'pp-2000': { width: 356, height: 242, unit: 'mm' },

  // Paper coffee cups (conical fan dieline guides, 4 oz -> 22 oz)
  'cup-paper-4oz': { width: 185.7, height: 71.7, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-4oz.svg' },
  'cup-paper-6oz': { width: 217.3, height: 89.6, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-6oz.svg' },
  'cup-paper-8oz': { width: 241.6, height: 106, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-8oz.svg' },
  'cup-paper-9oz': { width: 235.8, height: 107, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-9oz.svg' },
  'cup-paper-10oz': { width: 252.3, height: 114.1, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-10oz.svg' },
  'cup-paper-12oz': { width: 271.4, height: 126.5, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-12oz.svg' },
  'cup-paper-14oz': { width: 272.6, height: 133.2, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-14oz.svg' },
  'cup-paper-16oz': { width: 274.4, height: 146.1, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-16oz.svg' },
  'cup-paper-20oz': { width: 276, height: 167, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-20oz.svg' },
  'cup-paper-22oz': { width: 277.4, height: 172.5, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-22oz.svg' },

  // Paper coffee cups style 2 (ergonomic sloped lid, conical fan dieline guides, 4 oz -> 22 oz)
  'cup-paper-2-4oz': { width: 186.5, height: 72.6, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-4oz.svg' },
  'cup-paper-2-6oz': { width: 218.1, height: 90.5, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-6oz.svg' },
  'cup-paper-2-8oz': { width: 242.4, height: 106.9, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-8oz.svg' },
  'cup-paper-2-9oz': { width: 236.6, height: 108, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-9oz.svg' },
  'cup-paper-2-10oz': { width: 253.2, height: 115.1, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-10oz.svg' },
  'cup-paper-2-12oz': { width: 272.2, height: 127.5, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-12oz.svg' },
  'cup-paper-2-14oz': { width: 273.4, height: 134.2, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-14oz.svg' },
  'cup-paper-2-16oz': { width: 275.1, height: 147.2, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-16oz.svg' },
  'cup-paper-2-20oz': { width: 276.6, height: 168, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-20oz.svg' },
  'cup-paper-2-22oz': { width: 277.9, height: 173.6, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-22oz.svg' },

  // Paper coffee cup style 2 sleeves (heat-insulating cup sleeve conical fan dielines, 4 oz -> 22 oz)
  'cup-paper-2-4oz:sleeve': { width: 182.2, height: 49.7, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-4oz-sleeve.svg' },
  'cup-paper-2-6oz:sleeve': { width: 211, height: 59.9, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-6oz-sleeve.svg' },
  'cup-paper-2-8oz:sleeve': { width: 231.8, height: 69.7, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-8oz-sleeve.svg' },
  'cup-paper-2-9oz:sleeve': { width: 225.9, height: 69.8, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-9oz-sleeve.svg' },
  'cup-paper-2-10oz:sleeve': { width: 239.2, height: 75.4, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-10oz-sleeve.svg' },
  'cup-paper-2-12oz:sleeve': { width: 256.4, height: 82.4, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-12oz-sleeve.svg' },
  'cup-paper-2-14oz:sleeve': { width: 257.4, height: 85.3, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-14oz-sleeve.svg' },
  'cup-paper-2-16oz:sleeve': { width: 258.8, height: 91.2, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-16oz-sleeve.svg' },
  'cup-paper-2-20oz:sleeve': { width: 259, height: 101.3, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-20oz-sleeve.svg' },
  'cup-paper-2-22oz:sleeve': { width: 262.8, height: 103.4, unit: 'mm', guideSrc: '/assets/dielines/cup-paper-2-22oz-sleeve.svg' },

  // Flexible pouches & coffee stick packs (1:1 mm flat rectangular film roll & 5-panel box pouch dielines)
  'pouch-stick-18g': { width: 70, height: 154, unit: 'mm', guideSrc: '/assets/dielines/pouch-stick-18g.svg' },
  'pouch-box-zip-100g': { width: 320, height: 220, unit: 'mm', guideSrc: '/assets/dielines/pouch-box-zip-100g.svg' },
  'pouch-box-zip-250g': { width: 400, height: 270, unit: 'mm', guideSrc: '/assets/dielines/pouch-box-zip-250g.svg' },
  'pouch-box-zip-340g': { width: 420, height: 295, unit: 'mm', guideSrc: '/assets/dielines/pouch-box-zip-340g.svg' },
  'pouch-box-zip-500g': { width: 430, height: 345, unit: 'mm', guideSrc: '/assets/dielines/pouch-box-zip-500g.svg' },
  'pouch-box-zip-1kg': { width: 480, height: 425, unit: 'mm', guideSrc: '/assets/dielines/pouch-box-zip-1kg.svg' },
  'pouch-coffee-gusset-100g': { width: 230, height: 245, unit: 'mm', guideSrc: '/assets/dielines/pouch-coffee-gusset-100g.svg' },
  'pouch-coffee-gusset-250g': { width: 300, height: 310, unit: 'mm', guideSrc: '/assets/dielines/pouch-coffee-gusset-250g.svg' },
  'pouch-coffee-gusset-340g': { width: 330, height: 350, unit: 'mm', guideSrc: '/assets/dielines/pouch-coffee-gusset-340g.svg' },
  'pouch-coffee-gusset-500g': { width: 360, height: 380, unit: 'mm', guideSrc: '/assets/dielines/pouch-coffee-gusset-500g.svg' },
  'pouch-coffee-gusset-1kg': { width: 420, height: 490, unit: 'mm', guideSrc: '/assets/dielines/pouch-coffee-gusset-1kg.svg' },

  // Aseptic beverage cartons (1:1 mm Cropped_Design keylines)
  'tetra-prisma-330ml': { width: 202, height: 190, unit: 'mm', guideSrc: '/assets/dielines/tetra-prisma-330ml.svg' },
  'tetra-prisma-500ml': { width: 227, height: 216, unit: 'mm', guideSrc: '/assets/dielines/tetra-prisma-500ml.svg' },
  'tetra-prisma-1000ml': { width: 260, height: 305, unit: 'mm', guideSrc: '/assets/dielines/tetra-prisma-1000ml.svg' },
};

/** Dielines recorded for models that are not in the catalog yet. */
export const PENDING_ARTWORK_DIELINES: Readonly<Partial<Record<string, ArtworkDieline>>> = {};

const CIRCLE_PRINT_GUIDE_SRC = '/assets/dielines/circle-print-guide.svg';

/** Measured conformal bottom print diameters (mm) strictly inside each model's standing ring/chime. */
const BOTTOM_PRINT_DIAMETERS_MM: Readonly<Partial<Record<string, number>>> = {
  'can-180': 42,
  'can-250-short': 42,
  'can-250-slim': 41,
  'can-320': 41,
  'can-mango': 44,
  'can-500': 42,
  'glass-280-latte': 48,
  'glass-280-short-latte': 48,
  'basil-strawberry': 49,
  'glass-290-chia': 49,
  'glass-290-milk': 49,
  'glass-290-pullcap-basil': 49,
  'glass-290-pullcap-chia': 49,
  'glass-290-pullcap-milk': 49,
  'glass-300-milk': 47,
  'glass-485-milk': 51,
  'pet-nata-watermelon': 51,
  'pet-320-full-nata': 51,
  'pet-325-juice': 39,
  'pet-330-energy': 37,
  'pet-350-juice': 49,
  'pet-aloe': 47,
  'pet-500-full-label': 46,
  'pet-1000-juice': 62,
  'pet-1000-short-juice': 47,
  'pet-1500-short-label': 66,
  'pet-1500-juice': 66,
  'pp-500': 52,
  'pp-500-2': 51,
  'pp-1000': 55,
  'pp-1000-2': 66,
  'pp-1250': 71,
  'pp-2000': 68,
};

/** Measured cap-top printable disc diameters (mm) inside the outer cap bevel/rim. */
const CAP_TOP_PRINT_DIAMETERS_MM: Readonly<Partial<Record<string, number>>> = {
  'glass-280-latte': 43,
  'glass-280-short-latte': 42,
  'basil-strawberry': 24,
  'glass-290-chia': 24,
  'glass-290-milk': 24,
  'glass-290-pullcap-basil': 24,
  'glass-290-pullcap-chia': 24,
  'glass-290-pullcap-milk': 24,
  'glass-300-milk': 22,
  'glass-485-milk': 24,
  'pet-nata-watermelon': 23,
  'pet-320-full-nata': 23,
  'pet-325-juice': 32,
  'pet-330-energy': 22,
  'pet-350-juice': 26,
  'pet-aloe': 26,
  'pet-500-full-label': 26,
  'pet-1000-juice': 24,
  'pet-1000-short-juice': 23,
  'pet-1500-short-label': 26,
  'pet-1500-juice': 26,
  'pp-500': 35,
  'pp-500-2': 35,
  'pp-1000': 35,
  'pp-1000-2': 34,
  'pp-1250': 35,
  'pp-2000': 35,
};

const MIN = 0.01;
const finite=(v:number,f=0)=>Number.isFinite(v)?v:f;
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
export function getArtworkDieline(modelId:string):ArtworkDieline {
  const d=ARTWORK_DIELINES[modelId];
  if (d) return {...d};
  if (modelId.endsWith(':bottom')) {
    const baseId = modelId.slice(0, -':bottom'.length);
    const size = BOTTOM_PRINT_DIAMETERS_MM[baseId] ?? 45;
    return { width: size, height: size, unit: 'mm', guideSrc: CIRCLE_PRINT_GUIDE_SRC };
  }
  if (modelId.endsWith(':cap-top')) {
    const baseId = modelId.slice(0, -':cap-top'.length);
    const size = CAP_TOP_PRINT_DIAMETERS_MM[baseId] ?? 26;
    return { width: size, height: size, unit: 'mm', guideSrc: CIRCLE_PRINT_GUIDE_SRC };
  }
  return {width:3,height:2};
}
export function normalizeArtworkTransform(t:ArtworkTransform):ArtworkTransform { return {x:clamp(finite(t.x),-100,100),y:clamp(finite(t.y),-100,100),width:clamp(finite(t.width,1),MIN,100),height:clamp(finite(t.height,1),MIN,100)}; }
export function validArtworkTransform(v:unknown):v is ArtworkTransform { if(!v||typeof v!=='object') return false; const t=v as ArtworkTransform; return [t.x,t.y,t.width,t.height].every(Number.isFinite) && t.width>=MIN && t.height>=MIN; }
export function fitArtwork(imageWidth:number,imageHeight:number,dieline:ArtworkDieline,mode:'contain'|'cover'='contain'):ArtworkTransform {
 const iw=Math.max(finite(imageWidth,1),MIN), ih=Math.max(finite(imageHeight,1),MIN), fw=Math.max(finite(dieline.width,3),MIN), fh=Math.max(finite(dieline.height,2),MIN);
 const imageAspect=iw/ih, frameAspect=fw/fh; let width=1,height=1;
 if(mode==='contain'){ if(imageAspect>frameAspect) height=frameAspect/imageAspect; else width=imageAspect/frameAspect; }
 else { if(imageAspect>frameAspect) width=imageAspect/frameAspect; else height=frameAspect/imageAspect; }
 return {x:(1-width)/2,y:(1-height)/2,width,height};
}
export function panArtwork(start:ArtworkTransform,dx:number,dy:number):ArtworkTransform { const s=normalizeArtworkTransform(start); return normalizeArtworkTransform({...s,x:s.x+finite(dx),y:s.y+finite(dy)}); }
export function resizeArtwork(start:ArtworkTransform,handle:ArtworkHandle,dx:number,dy:number,lockRatio=false):ArtworkTransform {
 const s=normalizeArtworkTransform(start), x2=s.x+s.width,y2=s.y+s.height; let left=s.x,right=x2,top=s.y,bottom=y2;
 const ddx=finite(dx),ddy=finite(dy); const west=handle.includes('w'), east=handle.includes('e'), north=handle.includes('n'), south=handle.includes('s');
 if(east) right+=ddx; if(west) left+=ddx; if(south) bottom+=ddy; if(north) top+=ddy;
 if(lockRatio){ const scaleW=ddx*(west?-1:east?1:0)/s.width, scaleH=ddy*(north?-1:south?1:0)/s.height; const change=(east||west) && (!(south||north) || Math.abs(scaleW)>=Math.abs(scaleH)) ? scaleW : scaleH; const scale=Math.max(MIN/s.width,Math.min(100/s.width,Math.max(MIN/s.height,Math.min(100/s.height,1+change)))); const w=s.width*scale,h=s.height*scale; if(west) left=right-w; else if(east) right=left+w; else {const cx=(left+right)/2;left=cx-w/2;right=cx+w/2;} if(north) top=bottom-h; else if(south) bottom=top+h; else {const cy=(top+bottom)/2;top=cy-h/2;bottom=cy+h/2;} }
 if(right-left<MIN){ if(west) left=right-MIN; else right=left+MIN; } if(bottom-top<MIN){ if(north) top=bottom-MIN; else bottom=top+MIN; }
 return normalizeArtworkTransform({x:left,y:top,width:right-left,height:bottom-top});
}



