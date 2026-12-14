// Coordinates are in paper units, independent of the screen and zoom.
// Keep the original stroke format so old drafts, erasing and undo all agree.
export function bounds(lines) {
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for (const line of lines) {
        const r=line[1]/2;
        for (let i=2;i<line.length;i+=2) {
            left=Math.min(left,line[i]-r);
            right=Math.max(right,line[i]+r);
            top=Math.min(top,line[i+1]-r);
            bottom=Math.max(bottom,line[i+1]+r);
        }
    }
    return {left,top,right,bottom};
}

export function render(ctx,line,palette) {
    ctx.strokeStyle=palette[line[0]];
    ctx.lineWidth=line[1];
    ctx.lineCap=ctx.lineJoin='round';
    ctx.beginPath();
    ctx.moveTo(line[2],line[3]);
    for (let i=4;i<line.length-2;i+=2) {
        ctx.quadraticCurveTo(line[i],line[i+1],(line[i]+line[i+2])/2,(line[i+1]+line[i+3])/2);
    }
    ctx.lineTo(line.at(-2)+0.01,line.at(-1));
    ctx.stroke();
}

// Called only after a deliberate hold. Reject loops with gaps, corners,
// backtracking and short handwriting. Length is independent of sample rate.
export function straighten(line,scale) {
    if (line.length<6) return;
    const [,width,x,y]=line;
    const dx=line.at(-2)-x, dy=line.at(-1)-y;
    const chord=Math.hypot(dx,dy);
    let length=0, deviation=0;
    for (let i=4;i<line.length;i+=2) {
        length+=Math.hypot(line[i]-line[i-2],line[i+1]-line[i-1]);
        deviation=Math.max(deviation,Math.abs((line[i]-x)*dy-(line[i+1]-y)*dx));
    }
    if (chord*scale>=32 && length<1.17*chord && deviation<chord*Math.max(5/scale,0.085*chord)) {
        return [line[0],width,x,y,x+dx,y+dy];
    }
    if (line.length<22) return;
    const {left,right,top,bottom}=bounds([line]);
    const cx=(left+right)/2,cy=(top+bottom)/2;
    const r=(right-left+bottom-top-2*width)/4;
    if (r*scale<17 || chord>r*.65 || length<5.4*r || length>7.5*r) return;
    let rotation=0;
    for (let i=2;i<line.length;i+=2) {
        const a=line[i]-cx,b=line[i+1]-cy;
        if (Math.abs(Math.hypot(a,b)-r)>r*.19) return;
        if (i===2) continue;
        const u=line[i-2]-cx,v=line[i-1]-cy;
        const angle=Math.atan2(u*b-v*a,u*a+v*b);
        if (Math.abs(angle)>.95) return;
        rotation+=angle;
    }
    if (Math.abs(rotation)<5.5) return;
    const circle=[line[0],width];
    for (let i=0;i<96;i++) {
        const a=Math.PI*i/48;
        circle.push(Math.round(100*(cx+r*Math.cos(a)))/100,Math.round(100*(cy+r*Math.sin(a)))/100);
    }
    circle.push(circle[2],circle[3]);
    return circle;
}

// Render the complete drawing, including strokes outside the current view,
// on white paper. Never take a screenshot of the site or include account data.
export async function png(lines) {
    if (!lines.length) throw Error('empty');
    const {left,right,top,bottom}=bounds(lines);
    const w=right-left,h=bottom-top;
    const extent=Math.max(w,h);
    const scale=Math.min(24,Math.max(3,1024/extent),3000/extent);
    const canvas=document.createElement('canvas');
    const pad=64;
    canvas.width=Math.ceil(w*scale)+2*pad;
    canvas.height=Math.ceil(h*scale)+2*pad;
    try {
        const ctx=canvas.getContext('2d');
        ctx.fillStyle='#fff';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.setTransform(scale,0,0,scale,pad-left*scale,pad-top*scale);
        const palette=['#171b2c','#235ddd','#d73344'];
        for (const line of lines) render(ctx,line,palette);
        const image=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        if (!image) throw Error('PNG');
        return image;
    } finally {
        canvas.width=canvas.height=0;
    }
}

export function download(blob,name) {
    const link=document.createElement('a');
    link.download=name;
    link.href=URL.createObjectURL(blob);
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}

export const fileName=row=>['Матцентр',row.grade,row.series,'№ '+row.number].filter(Boolean).join(' — ').replace(/[^а-яёa-z0-9№. —-]/gi,'-')+'.png';
