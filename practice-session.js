// Provider keys are shared across tabs for the lifetime of the same-origin worker.
const keys=new Map();
self.onconnect=event=>{
    const port=event.ports[0];
    port.onmessage=({data,ports})=>{
        if(typeof data?.host!=='string')return;
        if(typeof data.value==='string')keys.set(data.host,data.value);
        else if(ports[0]){ports[0].postMessage(keys.get(data.host)||'');ports[0].close();}
    };
    port.start();
};
