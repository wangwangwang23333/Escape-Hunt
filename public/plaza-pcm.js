// Shared by the microphone worklet and browsers requiring the main-thread
// capture path. Every message contains exactly 40 ms of mono PCM16-LE.
export const rate=16000, samples=640, bytes=samples*2;

export function packetizer(inputRate,emit) {
  let weighted=0, filled=0, index=0, energy=0;
  let frame=new DataView(new ArrayBuffer(bytes));
  return input=>{
    for(let i=0;i<input.length;i++){
      // Integrate over a whole output sample. Integer units preserve the
      // fractional boundary at 44.1 kHz even across render quanta.
      let left=rate;
      while(left>0){
        const span=Math.min(inputRate-filled,left);
        weighted+=input[i]*span;
        filled+=span;
        left-=span;
        if(filled<inputRate)continue;
        const sample=Math.max(-1,Math.min(1,weighted/inputRate));
        weighted=filled=0;
        energy+=sample*sample;
        frame.setInt16(index*2,Math.min(32767,Math.round(sample*32768)),true);
        if(++index!==samples)continue;
        emit(frame.buffer,Math.sqrt(energy/samples));
        frame=new DataView(new ArrayBuffer(bytes));
        index=energy=0;
      }
    }
  };
}

if(typeof AudioWorkletProcessor!=='undefined'){
  class Capture extends AudioWorkletProcessor {
    constructor({processorOptions}){
      super();
      this.reset(processorOptions.epoch);
      this.port.onmessage=({data})=>{
        if(data.stop)this.push=null;
        else this.reset(data.epoch);
      };
    }
    reset(epoch){
      this.push=packetizer(sampleRate,(frame,volume)=>{
        this.port.postMessage({epoch,frame,volume,at:currentTime},[frame]);
      });
    }
    process(inputs){
      if(!this.push)return false;
      const signal=inputs[0]?.[0];
      if(signal)this.push(signal);
      // Leave the node's output silent. Never monitor the local microphone.
      return true;
    }
  }
  registerProcessor('plaza-capture',Capture);
}
