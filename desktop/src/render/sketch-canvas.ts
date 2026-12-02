// @ts-nocheck — 手绘五款（canvas 引擎，由 design-lab/anidoodle-proto 产品化）
"use strict";
/**
 * 手绘五款：平涂向量 / 铅笔淡彩 / 马克漫画 / 水墨国风 / 剪纸节日。
 * 引擎源码在 desktop/assets/sketch（core.js + motifs.js，浏览器端 canvas 绘制），
 * 本文件把 CardPage 映射成画布脚本的 __draft，输出完整 HTML 交给截图管线。
 * 封面只留标题与图案；正文标题+条目；尾页收尾问句 + 标签；不出现 ECHOQ 页脚。
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildMotionScript } from "./motion-scripts";

const W = 1080;
const H = 1440;

const ASSET_DIR = [
  path.join(__dirname, "sketch"),
  path.join(__dirname, "../../assets/sketch"),
  path.join(process.cwd(), "assets/sketch"),
].find((dir) => fs.existsSync(path.join(dir, "core.js"))) || path.join(__dirname, "../../assets/sketch");

const FONT_DIR = [
  path.join(__dirname, "fonts"),
  path.join(__dirname, "../../assets/fonts"),
  path.join(process.cwd(), "assets/fonts"),
].find((dir) => fs.existsSync(path.join(dir, "MaShanZheng-Regular.ttf"))) || path.join(__dirname, "../../assets/fonts");

interface SketchStyle {
  hand: string;
  handKey: string;
  bg: string;
  ink: string;
  accent: string;
  soft: string;
  titleFont: string;
  bodyFont: string;
  weight: number;
  pos: "top" | "center" | "bottom";
  zone: "right" | "left" | "under";
}

const STYLES: Record<string, SketchStyle> = {
  "sk-flat": {
    hand: "flat", handKey: "flat",
    bg: "#E9EEF3", ink: "#22262B", accent: "#E8623F", soft: "#5F6B76",
    titleFont: '"Microsoft YaHei","PingFang SC",sans-serif', bodyFont: '"Microsoft YaHei","PingFang SC",sans-serif', weight: 900,
    pos: "top", zone: "right",
  },
  "sk-pencil": {
    hand: "pencil", handKey: "pencil",
    bg: "#FFFAF3", ink: "#33302A", accent: "#C46A3E", soft: "#786F60",
    titleFont: '"MaShanZheng","KaiTi",serif', bodyFont: '"Microsoft YaHei","PingFang SC",sans-serif', weight: 400,
    pos: "center", zone: "left",
  },
  "sk-marker": {
    hand: "marker", handKey: "marker",
    bg: "#FFF8E7", ink: "#15122A", accent: "#EC4A22", soft: "#5E5768",
    titleFont: '"QingKe","Microsoft YaHei",sans-serif', bodyFont: '"Microsoft YaHei","PingFang SC",sans-serif', weight: 400,
    pos: "bottom", zone: "under",
  },
  "sk-sumie": {
    hand: "sumi", handKey: "sumi",
    bg: "#F3EDE0", ink: "#332F27", accent: "#B23A2E", soft: "#7C7465",
    titleFont: '"MaShanZheng","KaiTi",serif', bodyFont: '"MaShanZheng","KaiTi",serif', weight: 400,
    pos: "top", zone: "under",
  },
  "sk-cutpaper": {
    hand: "paper", handKey: "paper",
    bg: "#F0E6D2", ink: "#3A2418", accent: "#C73A2E", soft: "#77624F",
    titleFont: '"MaShanZheng","KaiTi",serif', bodyFont: '"Microsoft YaHei","PingFang SC",sans-serif', weight: 400,
    pos: "center", zone: "right",
  },
};

export function isCanvasSketchStyle(styleKey: unknown): boolean {
  return Object.prototype.hasOwnProperty.call(STYLES, String(styleKey || "").trim());
}

const COMMON = `
  var W=1080,H=1440;
  function F(ctx,fs,fam,wt){ctx.font=(wt||400)+" "+fs+"px "+fam;}
  function fontOf(st,fs,title){return (title?(st.weight||400):400)+" "+fs+"px "+(title?st.titleFont:st.bodyFont);}
  function wrapC(ctx,text,maxW){
    var out=[],cur="";
    text.split("\\n").forEach(function(para,pi){
      if(pi>0){out.push("");cur="";}
      for(var i=0;i<para.length;i++){
        var ch=para[i], test=cur+ch;
        if(ctx.measureText(test).width>maxW && cur.length){
          if("，。；、！？：）》」』%".indexOf(ch)>=0){out.push(cur+ch);cur="";}
          else{out.push(cur);cur=ch;}
        }
        else cur=test;
      }
      if(cur.length){out.push(cur);cur="";}
    });
    return out;
  }
  function countLines(ctx,text,maxW){return wrapC(ctx,text,maxW).length;}
  function flowText(ctx,st,text,o){
    var parts=String(text).split("{{BOX}}"), y=o.y, bi=0;
    if(o.font)ctx.font=o.font;
    for(var si=0;si<parts.length;si+=1){
      if(si>0){
        var blk=(o.blocks||[])[bi]; bi+=1;
        if(blk){
          var remain=countLines(ctx,parts[si],o.maxW);
          var need=y+blk.h+remain*o.fs*(o.lead||1.5);
          (o.avoid||[]).forEach(function(b){ if(b.top<need && b.bottom>y){ y=b.bottom+10; } });
          y+=blk.h;
          o._startY=y;
        }
      }
      var lines=wrapC(ctx,parts[si],o.maxW);
      for(var i=0;i<lines.length;i+=1){
        if(lines[i]===""){ y+=o.fs*0.5; continue; }
        var fy=y+o.fs*0.82;
        hlText(ctx,o.hl,o.x,y,fy,lines[i]);
        ctx.fillText(lines[i],o.x,fy);
        y+=o.fs*(o.lead||1.5);
      }
    }
    return y;
  }
  function pick(arr,seed){var r=mulberry32(seed);return arr[Math.floor(r()*arr.length)];}
  function tagLine(ctx,st,tags,x,y){
    ctx.font=fontOf(st,30,false); ctx.textAlign="left"; ctx.textBaseline="alphabetic";
    var cx=x;
    tags.forEach(function(t){
      var label="#"+t, w=ctx.measureText(label).width+56;
      ctx.strokeStyle=st.ink; ctx.globalAlpha=0.5; ctx.lineWidth=2.4;
      roundRect(ctx,cx,y-35,w,58,29); ctx.stroke(); ctx.globalAlpha=0.88;
      ctx.fillStyle=st.ink; ctx.fillText(label,cx+28,y+5);
      ctx.globalAlpha=1; cx+=w+18;
    });
  }
  function roundRect(ctx,x,y,w,h,r){
    ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);
    ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);ctx.lineTo(x+r,y+h);
    ctx.quadraticCurveTo(x,y+h,x,y+h-r);ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();
  }
  function hlText(ctx,kind,x,yTop,base,text){
    var w=ctx.measureText(text).width, fsz=parseFloat(ctx.font)||40;
    if(kind==="flat"){
      ctx.save();ctx.translate(x+w/2,yTop+fsz*0.55);ctx.rotate(-0.015);
      ctx.globalAlpha=0.42;ctx.fillStyle="#FFD64A";ctx.fillRect(-w/2-10,-fsz*0.66,w+20,fsz*0.86);ctx.restore();
    } else if(kind==="pencil"){
      penStroke(ctx,[[x-4,base+fsz*0.17],[x+w*0.55,base+fsz*0.23],[x+w+4,base+fsz*0.16]],{w:2.4,color:"#B5734C",alpha:0.7,wob:1.6,seed:7});
      penStroke(ctx,[[x-2,base+fsz*0.27],[x+w*0.6,base+fsz*0.32],[x+w,base+fsz*0.26]],{w:1.6,color:"#B5734C",alpha:0.4,wob:1.4,seed:8});
    } else if(kind==="marker"){
      ctx.save();ctx.translate(x+w/2,yTop+fsz*0.54);ctx.rotate(-0.03);
      ctx.globalAlpha=0.5;ctx.fillStyle="#FFD23E";ctx.fillRect(-w/2-8,-fsz*0.6,w+16,fsz*0.8);ctx.restore();
      ctx.save();ctx.globalAlpha=0.9;ctx.fillStyle="#15122A";
      ctx.fillRect(x-12,yTop+fsz*0.12,3,3);ctx.fillRect(x+w+9,yTop+fsz*0.1,3,3);ctx.restore();
    } else if(kind==="sumi"){
      ctx.save();ctx.globalAlpha=0.6;ctx.strokeStyle="#B08A3E";ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(x-4,base+fsz*0.16);ctx.lineTo(x+w+4,base+fsz*0.16);ctx.stroke();
      ctx.beginPath();ctx.moveTo(x-4,base+fsz*0.24);ctx.lineTo(x+w*0.9,base+fsz*0.24);ctx.stroke();
      ctx.globalAlpha=0.85;ctx.fillStyle="#B23A2E";ctx.fillRect(x+w+10,yTop+fsz*0.18,fsz*0.34,fsz*0.34);ctx.restore();
    } else if(kind==="paper"){
      paPiece(ctx,[[x-12,yTop+fsz*0.05],[x+w+12,yTop+fsz*0.02],[x+w+12,yTop+fsz*0.9],[x-12,yTop+fsz*0.94]],"#E8B64C",3,3);
    }
  }
  function coverMark(ctx,st,seed,x,y,w,h){
    var m=st.handKey; ctx.save();
    if(m==="flat"){
      ctx.globalAlpha=0.97;ctx.fillStyle="#E8623F";ctx.fillRect(x,y,w,h);
    } else if(m==="pencil"){
      mkPencilWash(ctx,ellipsePts(x+w*0.55,y+h*0.5,w*0.62,h*0.62,20),W,H,"#FBEFD6",0.85);
      penStroke(ctx,[[x+10,y+h*0.9],[x+w*0.5,y+h*0.97],[x+w-6,y+h*0.88]],{w:2.8,color:"#B5734C",alpha:0.55,wob:2,seed:seed+4});
      for(var i=0;i<5;i+=1){var hx=x-26-i*7,hy=y+h*0.22+i*13;penStroke(ctx,[[hx,hy],[hx+22,hy+42]],{w:1.5,color:"#8A8075",alpha:0.2,wob:1,seed:seed+9+i});}
    } else if(m==="marker"){
      ctx.translate(x+w/2,y+h/2);ctx.rotate(-0.018);
      ctx.globalAlpha=0.95;ctx.fillStyle="#FFD23E";ctx.fillRect(-w/2-18,-h/2-6,w+36,h+12);
      ctx.globalAlpha=0.9;ctx.fillStyle="#15122A";
      ctx.fillRect(-w/2-26,-h/2-2,10,5);ctx.fillRect(w/2+16,-h/2-2,10,5);
    } else if(m==="sumi"){
      ctx.globalAlpha=0.5;ctx.fillStyle="#CFC6B3";
      tracePath(ctx,ellipsePts(x+w*0.5,y+h*0.55,w*0.6,h*0.72,22),true);ctx.fill();
      ctx.globalAlpha=0.9;
      brushStroke(ctx,[[x-14,y+h*0.92],[x-6,y+h*0.4],[x-16,y-6]],{w0:16,w1:5,color:SM_N,alpha:0.8,seed:seed+2,bleed:true,flyingWhite:true});
      var sx=Math.min(x+w+12,W-46);
      ctx.fillStyle="#B23A2E";ctx.fillRect(sx,y+h-4,34,34);
      ctx.fillStyle="#F3EDE0";ctx.fillRect(sx+12,y+h+8,10,14);ctx.fillRect(sx+12,y+h+8,18,5);
    } else if(m==="paper"){
      paPiece(ctx,[[x-8,y-8],[x+w+10,y-12],[x+w+14,y+h+6],[x-12,y+h+10]],"#E8B64C",4,seed+1);
    }
    ctx.restore();
  }
  function headMark(ctx,st,seed,x,y,w,h){
    var m=st.handKey; ctx.save();
    if(m==="flat"){ctx.globalAlpha=0.92;ctx.fillStyle="#E8623F";ctx.fillRect(x-14,y,w+28,h);}
    else if(m==="pencil"){penStroke(ctx,[[x-6,y+h+4],[x+w*0.5,y+h+11],[x+w+10,y+h+3]],{w:2.6,color:"#B5734C",alpha:0.6,wob:1.8,seed:seed+3});}
    else if(m==="marker"){ctx.globalAlpha=0.55;ctx.fillStyle="#FFD23E";ctx.fillRect(x-14,y+h*0.28,w+28,h*0.7);}
    else if(m==="sumi"){ctx.translate(x+w+14,y+h*0.02);mSumiSeal(ctx,44,44,seed,0.9);}
    else if(m==="paper"){paPiece(ctx,[[x-14,y+4],[x+w+14,y],[x+w+14,y+h+2],[x-14,y+h+6]],"#E8B64C",3,seed+2);}
    ctx.restore();
  }
  function artNames(m){return Object.keys(MOTIFS[m]||{});}
  function coverArt(ctx,st,seed,pos){
    var r=mulberry32(seed+11), names=(COVER_POOL[st.handKey]||artNames(st.handKey)), band=COVER_BANDS[pos].art, span=band[1]-band[0], made=[];
    var count=Math.min(names.length,2+Math.floor(r()*2)), slots=count===2?[0.3,0.72]:[0.22,0.5,0.78], pool=names.slice();
    for(var k=0;k<count;k+=1){
      if(!pool.length) pool=names.slice();
      var name=pool.splice(Math.floor(r()*pool.length),1)[0];
      var base=span*(pos==="top"?(0.85+r()*0.35):(0.5+r()*0.42)), sz=motifSize(st.handKey,name,base);
      var cx=W*(slots[k]+(r()-0.5)*0.04), cy=band[0]+span*(0.52+(r()-0.5)*0.24);
      cy=Math.max(band[0]+sz[1]/2,Math.min(band[1]-sz[1]/2,cy));
      drawMotif(ctx,st.handKey,name,cx,cy,sz[0],sz[1],seed+k*31,0.96); made.push(1);
    }
    return made;
  }
  var WM={flat:["half","ring","wave"],pencil:["leaf","hatch"],marker:["lines","star","bubble"],sumi:["bamboo","seal","fan"],paper:["window","fish","lantern"]};
  function contentArt(ctx,st,seed,zone){
    var z=CONTENT_ZONES[zone], r=mulberry32(seed+5), names=artNames(st.handKey), blocks=[];
    if(zone==="under"){
      var wl=WM[st.handKey]||names, at=[[0.86,0.8,W*0.58,0.15],[0.83,0.2,W*0.26,0.13],[0.14,0.62,W*0.24,0.11]];
      for(var u=0;u<at.length;u+=1){
        var nm=wl[u%wl.length], s2=motifSize(st.handKey,nm,at[u][2]);
        drawMotif(ctx,st.handKey,nm,W*at[u][0],H*at[u][1],s2[0],s2[1],seed+u*37,at[u][3]);
      }
      return [];
    }
    var pool=names.slice();
    for(var i=0;i<3;i+=1){
      if(!pool.length) pool=names.slice();
      var name=pool.splice(Math.floor(r()*pool.length),1)[0];
      var base=z.artW*(0.86+r()*0.3), sz=motifSize(st.handKey,name,base);
      var k=Math.min(1,z.artW*1.02/sz[0]), cw=sz[0]*k, ch=sz[1]*k;
      var cx=z.artX+z.artW*0.5+(r()-0.5)*40, cy=z.artYs[i]+(r()-0.5)*40;
      drawMotif(ctx,st.handKey,name,cx,cy,cw,ch,seed+i*41,0.96);
      blocks.push({top:cy-ch*0.5,h:ch*0.92});
    }
    return blocks;
  }
  function endingArt(ctx,st,seed){
    var r=mulberry32(seed+9), names=artNames(st.handKey);
    for(var k=0;k<2;k+=1){
      var name=names[Math.floor(r()*names.length)], base=W*(0.2+r()*0.06), sz=motifSize(st.handKey,name,base);
      drawMotif(ctx,st.handKey,name,W*(0.12+k*0.76),H*0.76,sz[0],sz[1],seed+k*23,0.9);
    }
  }
  function fitText(ctx,text,maxW){
    var t=String(text);
    if(ctx.measureText(t).width<=maxW)return t;
    while(t.length>1 && ctx.measureText(t+"…").width>maxW) t=t.slice(0,-1);
    return t+"…";
  }
  function chipRow(ctx,st,x,y,w){
    var items=window.__draft.items, per=2, cw=w/per;
    ctx.textAlign="left";
    items.forEach(function(it,i){
      var row=Math.floor(i/per), cx=x+(i%per)*cw, cy=y+row*84;
      ctx.save();
      ctx.strokeStyle=st.accent;ctx.lineWidth=3;roundRect(ctx,cx,cy-41,58,58,13);ctx.stroke();
      ctx.fillStyle=st.accent;ctx.font="700 30px 'Microsoft YaHei',sans-serif";ctx.fillText("0"+(i+1),cx+13,cy-2);
      ctx.fillStyle=st.soft;ctx.font="400 28px 'Microsoft YaHei',sans-serif";
      ctx.fillText(fitText(ctx,it.t,cw-100),cx+74,cy-2);
      ctx.restore();
    });
  }
  function drawCover(ctx,st,seed,pos){
    var band=COVER_BANDS[pos].title, x=64, maxW=948;
    ctx.textAlign="left";ctx.textBaseline="alphabetic";
    var fs=104,lh=fs*1.22;
    ctx.font=fontOf(st,fs,true);
    var lines=wrapC(ctx,window.__draft.title,maxW);
    if(lines.length>3){fs=86;lh=fs*1.24;ctx.font=fontOf(st,fs,true);lines=wrapC(ctx,window.__draft.title,maxW);}
    var mw=0;lines.forEach(function(l){mw=Math.max(mw,ctx.measureText(l).width);});
    var titleH=lines.length*lh;
    var y0=band[0]+Math.max(0,(band[1]-band[0]-titleH)/2)-16;
    if(y0<band[0]-10) y0=band[0]-10;
    if(y0+titleH>1392) y0=1392-titleH;
    coverMark(ctx,st,seed,x-14,y0-16,mw+62,titleH+34);
    ctx.fillStyle=st.ink;ctx.font=fontOf(st,fs,true);
    lines.forEach(function(l,i){ctx.fillText(l,x,y0+lh*i+fs*0.86);});
  }
  function drawContent(ctx,st,seed,zone,blocks){
    var z=CONTENT_ZONES[zone], x=z.x, maxW=z.maxW;
    var avoid=[], blk=[];
    ctx.textAlign="left";ctx.textBaseline="alphabetic";
    var hfs=68;ctx.font=fontOf(st,hfs,true);
    var hlines=wrapC(ctx,window.__draft.section,maxW);
    var hmw=0;hlines.forEach(function(l){hmw=Math.max(hmw,ctx.measureText(l).width);});
    var hy=z.titleY;
    headMark(ctx,st,seed,x-10,hy-10,hmw+20,hfs*1.02);
    ctx.fillStyle=st.ink;
    hlines.forEach(function(l,i){ctx.fillText(l,x,hy+hfs*0.92+i*hfs*1.3);});
    var items=window.__draft.items, sparse=items.length<=1;
    var tfs=sparse?56:48, dfs=sparse?44:40;
    var y=hy+hlines.length*hfs*1.3+(sparse?96:40);
    for(var i=0;i<items.length;i+=1){
      var it=items[i], ind=sparse?120:100, tx=x+ind, tw=maxW-ind;
      var opt={x:tx,y:y,maxW:tw,fs:tfs,lead:1.35,blocks:[blk[i]||{top:0,h:0}],avoid:avoid};
      ctx.fillStyle=st.ink;ctx.font=fontOf(st,tfs,true);
      var ty=flowText(ctx,st,"{{BOX}}"+it.t,opt);
      var startY=opt._startY||y;
      ctx.fillStyle=st.accent;ctx.font="800 "+(sparse?76:68)+"px 'Microsoft YaHei',sans-serif";
      ctx.fillText("0"+(i+1),x,startY+(sparse?66:58));
      ctx.fillStyle=st.soft;ctx.font=fontOf(st,dfs,false);
      var dy=flowText(ctx,st,it.d,{x:tx,y:ty+6,maxW:tw,fs:dfs,lead:1.4,avoid:avoid});
      y=dy+(sparse?24:14);
    }
    if(window.__draft.tip){
      ctx.save();ctx.fillStyle=st.accent;
      ctx.font="700 26px 'Microsoft YaHei',sans-serif";ctx.fillText("一句话",64,1264);
      ctx.fillStyle=st.ink;ctx.font=fontOf(st,36,false);
      ctx.fillText(window.__draft.tip,64,1310);ctx.restore();
    }
    ctx.save();ctx.globalAlpha=0.3;ctx.strokeStyle=st.ink;ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(64,1352);ctx.lineTo(1016,1352);ctx.stroke();ctx.restore();
  }
  function drawEnding(ctx,st,seed,opt){
    var x=64, maxW=920, fs=80;
    ctx.textAlign="left";ctx.textBaseline="alphabetic";
    ctx.font=fontOf(st,fs,true);
    var lines=wrapC(ctx,window.__draft.outro,maxW);
    var total=lines.length*fs*1.44+54+52;
    var y=Math.max(260,Math.min(680,(H-total)/2-60));
    ctx.fillStyle=st.ink;
    y=flowText(ctx,st,window.__draft.outro,{x:x,y:y,maxW:maxW,fs:fs,lead:1.44});
    tagLine(ctx,st,window.__draft.tags,x,y+62);
  }
  function __render(kind,seed,opt){
    var st=window.__st, cv=document.getElementById("cv"), ctx=cv.getContext("2d");
    ctx.textAlign="left";ctx.textBaseline="alphabetic";
    ctx.fillStyle=st.bg;ctx.fillRect(0,0,W,H);
    if(kind==="cover"){lav(ctx,W,H,st.handKey,seed+5,0.16);coverArt(ctx,st,seed,opt.pos);drawCover(ctx,st,seed,opt.pos);}
    else if(kind==="content"){lav(ctx,W,H,st.handKey,seed+5,0.13);var b=contentArt(ctx,st,seed,opt.zone);drawContent(ctx,st,seed,opt.zone,b);}
    else{lav(ctx,W,H,st.handKey,seed+5,0.16);endingArt(ctx,st,seed);drawEnding(ctx,st,seed,opt);}
  }
`;

let cachedSources: { core: string; motifs: string } | null = null;
function sources(): { core: string; motifs: string } {
  if (cachedSources) return cachedSources;
  cachedSources = {
    core: fs.readFileSync(path.join(ASSET_DIR, "core.js"), "utf8"),
    motifs: fs.readFileSync(path.join(ASSET_DIR, "motifs.js"), "utf8"),
  };
  return cachedSources;
}

function fontFaces(): string {
  const faces: Array<[string, string]> = [
    ["MaShanZheng", "MaShanZheng-Regular.ttf"],
    ["QingKe", "ZCOOLQingKeHuangYou-Regular.ttf"],
  ];
  return faces
    .filter(([, file]) => fs.existsSync(path.join(FONT_DIR, file)))
    .map(([family, file]) => `@font-face{font-family:"${family}";src:url("${pathToFileURL(path.join(FONT_DIR, file)).href}") format("truetype");font-display:block}`)
    .join("");
}

/** 手绘五款统一清除 emoji（图形由画法承担，不混表情） */
function stripEmoji(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2300}-\u{23FF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
function cleanText(value: unknown): string {
  return stripEmoji(value).replace(/^[✅✔✓⚠️📌🔍⏰👉\-\s]+/, "").trim();
}
function splitItem(value: unknown): { t: string; d: string } {
  const text = cleanText(value);
  const labeled = /^(.{1,14})[：:]\s*(.+)$/.exec(text);
  if (labeled) return { t: labeled[1], d: labeled[2] };
  const head = text.split(/[，,。！？；]/)[0] || text;
  const tail = head && text.startsWith(head) ? text.slice(head.length).replace(/^[，,。！？；\s]+/, "") : "";
  return { t: head.slice(0, 18), d: tail };
}
function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** CardPage → 画布脚本的草稿结构（cover/content/ending 三类）。 */
function draftFromPage(page: any): Record<string, unknown> {
  const tags = Array.isArray(page.tags) ? page.tags.map((tag: any) => stripEmoji(tag)).filter(Boolean).slice(0, 4) : [];
  if (page.kind === "cover") {
    return { title: stripEmoji(page.title || ""), lead: "", section: "", items: [], tip: "", outro: "", tags };
  }
  if (page.kind === "ending") {
    return { title: "", lead: "", section: "", items: [], tip: "", outro: stripEmoji(page.subtitle || page.title || ""), tags };
  }
  const items = (page.items || []).slice(0, 5).map((item: any) => splitItem(item.text));
  return { title: "", lead: "", section: stripEmoji(page.section || "重点"), items, tip: "", outro: "", tags };
}

export interface SketchCanvasOptions {
  motion?: boolean;
  motionDuration?: number;
  motionTemplate?: string;
  seedShift?: number;
}

/** 手绘单页 HTML（1080×1440）。 */
export function renderSketchCanvasPage(page: any, styleKey: string, options: SketchCanvasOptions = {}): string {
  const style = STYLES[String(styleKey || "").trim()] || STYLES["sk-flat"];
  const kind = page.kind === "cover" ? "cover" : page.kind === "ending" ? "ending" : "content";
  const opt = kind === "cover" ? { pos: style.pos } : kind === "content" ? { zone: style.zone } : { ev: 0 };
  const seed = (hashSeed(`${page.title || page.section || "sketch"}|${styleKey}`) + (options.seedShift || 0) + (page.index || 0) * 97) >>> 0;
  const { core, motifs } = sources();
  const init =
    "window.__st=" + JSON.stringify({ ...style }) +
    ";window.__draft=" + JSON.stringify(draftFromPage(page)).replace(/</g, "\\u003c") +
    ";window.addEventListener('load',function(){document.fonts.ready.then(function(){__render(" +
    JSON.stringify(kind) + "," + seed + "," + JSON.stringify(opt) + ");});});";
  const script = ["(function(){", core, motifs, COMMON, init, "})();"].join("\n");
  const motion = options.motion
    ? `<div id="motion-bar"></div><script>${buildMotionScript({ template: options.motionTemplate || "fade-seq", duration: options.motionDuration || 6, els: ".m-el" })}</script>`
    : "";
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${fontFaces()}html,body{margin:0;padding:0;width:${W}px;height:${H}px;overflow:hidden;background:#fff}canvas{display:block}</style></head><body>
  <canvas id="cv" width="${W}" height="${H}"></canvas>
  <script>${script}</script>${motion}</body></html>`;
}
