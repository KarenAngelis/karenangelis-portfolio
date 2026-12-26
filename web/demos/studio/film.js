const tau=Math.PI*2;
const clamp=n=>Math.max(0,Math.min(n,1));
const ease=n=>1-(1-clamp(n))**3;

export function frame(canvas,model,colors,words,t,logo) {
  const invite=model==='convite';
  const c=canvas.getContext('2d');
  const [ink,accent,bg,light]=colors;
  function text(s,y,font,color,width=465) {
    c.font=font;
    c.textAlign='center';
    c.textBaseline='middle';
    c.fillStyle=color;
    c.fillText(s,270,y,width);
  }
  function appear(delay,draw) {
    const amount=ease((t-delay)/.78);
    c.save();
    c.globalAlpha=amount;
    c.translate(0,42*(1-amount));
    draw();
    c.restore();
  }
  c.fillStyle=invite?light:ink;
  c.fillRect(0,0,540,960);
  if(model==='marca') {
    const glow=c.createRadialGradient(270,370,0,270,370,460);
    glow.addColorStop(0,accent);
    glow.addColorStop(1,ink);
    c.fillStyle=glow;
    c.fillRect(0,0,540,960);
    c.save();
    c.translate(270,356);
    for(let i=0;i<24;i++) {
      c.rotate(tau/24);
      c.strokeStyle=i%3===0?light:bg;
      c.globalAlpha=.38;
      c.beginPath();
      c.ellipse(0,0,192+36*Math.sin(t*1.6+i*.25),250+18*Math.cos(t+i),t*.35,0,tau);
      c.stroke();
    }
    c.globalAlpha=1;
    const scale=.68+.32*ease(t/.95)+.025*Math.sin(t*3);
    c.scale(scale,scale);
    c.fillStyle=light;
    c.beginPath();
    c.arc(0,0,150,0,tau);
    c.fill();
    if(logo) c.drawImage(logo,-141,-70,282,141);
    else {
      c.translate(-270,0);
      text(Array.from(words[0])[0].toUpperCase(),10,'italic bold 172px Georgia',ink,210);
    }
    c.restore();
    appear(.3,()=>text(words[0],661,'bold 68px Arial',light));
    appear(1,()=>text(words[1],731,'30px Georgia',light));
    appear(2,()=>text(words[2],820,'bold 25px Arial',light,432));
  } else if(invite) {
    function bloom(x,y,r,count,color,phase) {
      c.save();
      c.translate(x,y);
      c.rotate(phase+.08*t);
      const scale=.4+.6*ease((t-phase*.1)/1.7);
      c.scale(scale,scale);
      for(let i=0;i<count;i++) {
        c.rotate(tau/count);
        const gradient=c.createLinearGradient(0,0,r,0);
        gradient.addColorStop(0,ink);
        gradient.addColorStop(.57,color);
        gradient.addColorStop(1,bg);
        c.fillStyle=gradient;
        c.beginPath();
        c.ellipse(r*.49,0,r*.52,r*.16,0,0,tau);
        c.fill();
      }
      c.fillStyle=ink;
      c.beginPath();
      c.arc(0,0,r*.14,0,tau);
      c.fill();
      c.restore();
    }
    for(const [x,y,r,p] of [[60,85,216,1],[464,45,178,2],[543,221,95,4],[60,930,174,3],[467,882,222,1],[283,958,107,4]]) {
      bloom(x,y,r,15,p%2?accent:bg,p);
    }
    c.strokeStyle=ink;
    c.lineWidth=1.5;
    c.beginPath();
    c.roundRect(32,32,476,896,233);
    c.stroke();
    text('C O N V I T E',328,'bold 18px Arial',ink);
    text(words[0],432+7*Math.sin(t),'italic 82px Georgia',ink,440);
    appear(.7,()=>text(words[1],513,'26px Georgia',ink,428));
    appear(2.1,()=>text(words[2],602,'bold 23px Arial',ink,420));
  } else {
    c.save();
    c.translate(270,453);
    c.rotate(-.3+t*.16);
    for(let i=0;i<16;i++) {
      c.rotate(tau/16);
      const radius=252+24*Math.sin(i*3+t*4);
      c.fillStyle=i%2?accent:bg;
      c.beginPath();
      c.moveTo(radius,0);
      c.lineTo(620,0);
      c.lineTo(620,130);
      c.closePath();
      c.fill();
    }
    c.restore();
    c.save();
    c.translate(270,414);
    c.rotate(-.09+.04*Math.sin(t*3));
    const pulse=1+.035*Math.cos(tau*t*2);
    c.scale(pulse,pulse);
    c.fillStyle=light;
    c.beginPath();
    c.roundRect(-241,-103,482,206,44);
    c.fill();
    c.translate(-270,-414);
    text(words[0],422,'900 135px Arial',ink,440);
    c.restore();
    appear(.48,()=>text(words[1],576,'bold 34px Arial',light,372));
    appear(1.5,()=>{
      c.fillStyle=accent;
      c.beginPath();
      c.roundRect(43,730,454,84,42);
      c.fill();
      text(words[2],774,'bold 28px Arial',ink,410);
    });
  }
}

// Both preview and export share the same eight-second score.
function score(ctx,index,output,offset) {
  const soft=index===1;
  const notes=soft?[261.63,329.63,392,493.88,440,392,329.63,293.66]:[164.81,329.63,246.94,392,146.83,293.66,220,329.63];
  for(let i=0;i<16;i++) {
    const start=offset+i*.5;
    for(const octave of [1,.5]) {
      const osc=ctx.createOscillator();
      const gain=ctx.createGain();
      osc.type=soft?'sine':'triangle';
      osc.frequency.value=notes[i%8]*octave;
      gain.gain.setValueAtTime(0,start);
      gain.gain.linearRampToValueAtTime(.18,start+.018);
      gain.gain.exponentialRampToValueAtTime(.0001,Math.min(offset+7.99,start+(soft?1.48:.44)));
      osc.connect(gain).connect(output);
      osc.start(start);
      osc.stop(Math.min(offset+8,start+1.5));
    }
  }
}

let player;
export function stop() { player?.finish(); }
// Reuse the exact take from preview for export. Keep it in memory for this page only.
let take;
async function voice(text,ctx,signal) {
  if(take?.text===text) return take.audio;
  const response=await fetch('/api/voice',{method:'POST',body:text,signal,credentials:'omit'});
  if(response.status===422) throw new Error('Use uma frase curta, com letras, números e pontuação comum.');
  if(response.status===429) throw new Error('Voz ocupada. Tente novamente em alguns segundos.');
  if(!response.ok) throw new Error('Voz indisponível. Tente novamente ou deixe a narração em branco.');
  const audio=await ctx.decodeAudioData(await response.arrayBuffer());
  if(audio.duration>8.4) throw new Error('A fala ficou longa para oito segundos. Encurte a frase e tente novamente.');
  if(!signal.aborted) take={text,audio};
  return audio;
}

export async function play(canvas,song,record,text,draw,done,fail) {
  stop();
  const streams=[];
  const controller=new AbortController();
  let audio,destination,errorMessage;
  const timeout=setTimeout(()=>{errorMessage='A voz demorou a responder. Tente de novo.';finish()},25000);
  let ctx,recorder,animation,ended=false,complete=false;
  function finish(success=false) {
    if(ended) return;
    ended=true;
    clearTimeout(timeout);
    controller.abort();
    cancelAnimationFrame(animation);
    document.removeEventListener('visibilitychange',visibility);
    if(recorder?.state==='recording') recorder.stop();
    streams.forEach(track=>track.stop());
    ctx?.close();
    player=null;
    if(!success) fail(errorMessage);
    else if(!record) done();
  }
  function visibility() { if(document.hidden) finish(); }
  player={finish};
  document.addEventListener('visibilitychange',visibility);
  try {
    if(song!==2||text) {
      ctx=new AudioContext();
      await ctx.resume();
      if(text&&!ended) audio=await voice(text,ctx,controller.signal);
      destination=ctx.destination;
      if(ended) return;
    }
    if(record) {
      const stream=canvas.captureStream(30);
      streams.push(...stream.getTracks());
      if(ctx) {
        const dest=ctx.createMediaStreamDestination();
        const audioTrack=dest.stream.getAudioTracks()[0];
        stream.addTrack(audioTrack);
        streams.push(audioTrack);
        destination=dest;
      }
      // Prefer H.264 for mobile players. Some browsers only encode WebM or VP9.
      const codec=!ctx?'avc1.42E01F':'avc1.42E01F,mp4a.40.2';
      const mimeType=['video/mp4;codecs='+codec,'video/mp4','video/webm']
        .find(type=>MediaRecorder.isTypeSupported(type));
      if(!mimeType) throw new Error('Formato de vídeo indisponível');
      recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4000000});
      const chunks=[];
      recorder.ondataavailable=e=>{if(e.data.size) chunks.push(e.data)};
      recorder.onerror=()=>finish();
      recorder.onstop=()=>{if(complete) chunks.length?done(new Blob(chunks,{type:mimeType.split(';')[0]})):fail()};
      recorder.start();
    }
    if(ctx) {
      const offset=ctx.currentTime;
      if(song!==2) {
        const bed=ctx.createGain();
        bed.gain.value=audio ? .32 : 1;
        bed.connect(destination);
        score(ctx,song,bed,offset);
      }
      if(audio) {
        const speech=ctx.createBufferSource();
        speech.buffer=audio;
        speech.playbackRate.value=Math.max(1,audio.duration/7.55);
        speech.connect(destination);
        speech.start(offset+.2);
      }
    }
    clearTimeout(timeout);
    draw(0);

    const start=performance.now();
    function tick() {
      if(ended) return;
      const time=(performance.now()-start)/1000;
      draw(Math.min(time,8));
      if(time>=8) {
        complete=true;
        finish(true);
      } else animation=requestAnimationFrame(tick);
    }
    tick();
  } catch (error) {
    if(ended) return;
    if(text) errorMessage=error.name==='Error'?error.message:'Falha ao preparar a narração ou o vídeo. Tente novamente.';
    finish();
  }
}
