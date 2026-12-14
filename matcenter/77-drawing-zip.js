// PNG is already compressed. Store it as-is in a UTF-8 ZIP, reading one
// image at a time so canvases for an entire archive never coexist.
const lookup=Uint32Array.from({length:256},(_,i)=>{
    for (let k=0;k<8;k++) i=(i>>>1)^((i&1)?0xedb88320:0);
    return i;
});
function crc32(data) {
    let v=-1;
    for (const byte of data) v=(v>>>8)^lookup[(v^byte)&255];
    return v^-1;
}
function header(signature,size) {
    const view=new DataView(new ArrayBuffer(size));
    view.setUint32(0,signature,true);
    return view;
}
export async function archive(rows,encode) {
    const files=[],directory=[];
    const encoder=new TextEncoder();
    let offset=0,length=0;
    if (rows.length>65535) throw Error('ZIP64');
    for (const [i,row] of rows.entries()) {
        const {name,blob}=await encode(row,i);
        const file=encoder.encode((i+1)+' - '+name);
        const local=header(0x04034b50,30);
        local.setUint16(4,20,true);
        local.setUint16(6,0x0800,true);
        local.setUint16(12,33,true); // 1980-01-01, minimum DOS date
        local.setUint32(14,crc32(new Uint8Array(await blob.arrayBuffer())),true);
        local.setUint32(18,blob.size,true);
        local.setUint32(22,blob.size,true);
        local.setUint16(26,file.length,true);
        files.push(local,file,blob);
        const entry=header(0x02014b50,46);
        entry.setUint16(4,20,true);
        new Uint8Array(entry.buffer,6,26).set(new Uint8Array(local.buffer,4));
        entry.setUint32(42,offset,true);
        directory.push(entry,file);
        offset+=30+file.length+blob.size;
        length+=46+file.length;
        if (file.length>65535 || offset+length>0xffffffff) throw Error('ZIP64');
    }
    const end=header(0x06054b50,22);
    end.setUint16(8,rows.length,true);
    end.setUint16(10,rows.length,true);
    end.setUint32(12,length,true);
    end.setUint32(16,offset,true);
    return new Blob([...files,...directory,end],{type:'application/zip'});
}
