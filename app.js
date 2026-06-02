/* StudySpark - app.js
   Implementación cliente que simula backend con localStorage.
*/
(function(){
  // --- Helpers ---
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,8);

  // --- State ---
  const DB_KEY = 'studyspark:v1';
  let state = {
    notes: [],
    subjects: [ {id:'gen',name:'General',color:'#8b5cf6'} ],
    profile: {xp:0,level:1,avatar:'🦄',favColor:'#8b5cf6'},
    settings: {theme:'dark',showBg:true},
    stats: {timeStudied:0,streak:0}
  };

  // --- Persistence ---
  function load(){
    try{
      const raw = localStorage.getItem(DB_KEY);
      if(raw) state = Object.assign(state, JSON.parse(raw));
    }catch(e){console.warn('load error',e)}
  }
  function save(){
    localStorage.setItem(DB_KEY, JSON.stringify(state));
  }

  // --- UI bindings ---
  function el(id){return document.getElementById(id)}

  function showToast(msg, time=2200){
    const t = el('toast'); t.textContent = msg; t.style.display='block';
    setTimeout(()=> t.style.display='none', time);
  }

  // --- Render ---
  function renderSubjects(){
    const cont = el('subjects'); cont.innerHTML='';
    state.subjects.forEach(s=>{
      const b = document.createElement('div'); b.className='subject-pill'; b.textContent=s.name; b.style.background=`linear-gradient(90deg, ${s.color}33, ${s.color}22)`;
      b.onclick = ()=> filterBySubject(s.id);
      cont.appendChild(b);
    });
    const sel = el('note-subject'); sel.innerHTML=''; state.subjects.forEach(s=>{ const o=document.createElement('option'); o.value=s.id; o.textContent=s.name; sel.appendChild(o)});
  }

  function renderNotesList(){
    el('notes-list').innerHTML='';
    state.notes.slice().reverse().forEach(n=>{
      const d = document.createElement('div'); d.className='note-item';
      d.innerHTML = `<div><strong>${n.title||'Sin título'}</strong><div class="muted">${n.tags? n.tags.join(', '):''}</div></div><div class="actions"><button class="btn small">Abrir</button></div>`;
      d.querySelector('button').onclick = ()=> openNote(n.id);
      el('notes-list').appendChild(d);
    });
    el('notes-count').textContent = state.notes.length;
    const recent = el('recent-notes'); recent.innerHTML=''; state.notes.slice().reverse().slice(0,4).forEach(n=>{ const r=document.createElement('div'); r.className='note-item'; r.innerHTML=`<div><strong>${n.title||'Sin título'}</strong><div class="muted">${n.subjectName||'General'}</div></div>`; recent.appendChild(r)});
  }

  function renderProfile(){
    el('xp').querySelector('span').textContent = state.profile.xp||0;
    el('level').textContent = state.profile.level||1;
  }

  // --- Actions ---
  function openNote(id){
    const n = state.notes.find(x=>x.id===id); if(!n) return showToast('Nota no encontrada');
    el('note-title').value = n.title; el('editor').innerHTML = n.content; el('note-subject').value = n.subjectId || 'gen'; el('note-tags').value = (n.tags||[]).join(', ');
    switchView('notes');
  }

  function saveNote(){
    const title = el('note-title').value.trim(); const content = el('editor').innerHTML.trim(); const subjectId = el('note-subject').value; const tags = el('note-tags').value.split(',').map(t=>t.trim()).filter(Boolean);
    if(!content) return showToast('Escribe algo en la nota antes de guardar');
    // if an existing note with same content exists, update if title matches
    let note = state.notes.find(n=>n.title===title && n.subjectId===subjectId && n.content===content);
    if(!note){ note = {id:uid(), title, content, subjectId, tags, created:Date.now()}; state.notes.push(note); }
    else { note.title=title; note.content=content; note.tags=tags }
    note.subjectName = (state.subjects.find(s=>s.id===subjectId)||{}).name||'General';
    save(); renderNotesList(); showToast('Nota guardada'); addXP(10);
  }

  function newNote(){ el('note-title').value=''; el('editor').innerHTML=''; el('note-tags').value=''; el('note-subject').value='gen'; switchView('notes'); }

  function addSubject(){ const name = prompt('Nombre de la materia'); if(!name) return; const s = {id:uid(),name, color: randomColor()}; state.subjects.push(s); save(); renderSubjects(); showToast('Materia creada'); }

  function randomColor(){ const colors=['#f472b6','#fb923c','#60a5fa','#34d399','#8b5cf6','#06b6d4']; return colors[Math.floor(Math.random()*colors.length)]; }

  // --- Simple NLP heuristics for generating questions/flashcards ---
  function extractCandidates(html){
    // crude: split by paragraphs and lines, take sentences with keywords or definitions
    const text = html.replace(/<[^>]+>/g,'\n'); const lines = text.split(/\n+/).map(l=>l.trim()).filter(Boolean);
    const candidates = [];
    lines.forEach(line=>{
      if(line.length<20) return;
      // if contains ':', '-', '—' treat as term:definition
      if(/:|—|-/.test(line) && /\w+:/.test(line)){
        const parts = line.split(/:|—|-/); const term = parts[0].trim(); const def = parts.slice(1).join(':').trim(); if(term && def) candidates.push({type:'card',q:term,a:def});
      } else if(/[A-ZÁÉÍÓÚ][^?!.]{5,}\b(is|es|are|son|fue|es una|significa)\b/i.test(line)){
        candidates.push({type:'card',q:line.split(/\b(is|es|are|son|fue|significa)\b/i)[0].trim(), a:line});
      } else if(/[?¿]/.test(line)){
        candidates.push({type:'mcq',q:line.replace(/[?¿].*/,''), a:null});
      }
    });
    // fallback: take sentences
    if(candidates.length===0){
      lines.slice(0,6).forEach(line=> candidates.push({type:'card',q:line.slice(0,40)+'...',a:line}))
    }
    return candidates;
  }

  function generateFlashcardsFromNote(note){
    const cand = extractCandidates(note.content);
    const cards = cand.map(c=>({id:uid(),front:c.q,back:c.a||'Explica con tus palabras.'}));
    return cards;
  }

  function generateQuizFromNote(note, count=6){
    const cand = extractCandidates(note.content).filter(c=>c.type!=='card');
    const quiz = [];
    const pool = cand.length? cand: extractCandidates(note.content).slice(0,8);
    for(let i=0;i<count;i++){
      const item = pool[i%pool.length];
      quiz.push({id:uid(),q:item.q,options: generateOptions(item),answer:0});
    }
    return quiz;
  }

  function generateOptions(item){
    // naive options: variants of phrase
    const base = item.q || 'Pregunta';
    const opts = [base, base + ' (opción B)', base + ' (opción C)', 'Ninguna de las anteriores'];
    return opts.sort(()=>Math.random()-0.5);
  }

  // --- Study flows ---
  function openFlashcards(){
    if(state.notes.length===0) return showToast('Crea una nota primero');
    const note = state.notes[state.notes.length-1]; const cards = generateFlashcardsFromNote(note);
    renderFlashcards(cards);
  }

  function renderFlashcards(cards){
    let idx=0; const out = el('study-content'); out.innerHTML='';
    const cardEl = document.createElement('div'); cardEl.className='flashcard'; cardEl.innerHTML = `<div class="card-inner"><div class="front">${cards[0].front}</div><div class="back" style="display:none">${cards[0].back}</div></div><div class="fc-controls"><button id="flip">Voltear</button><button id="next">Siguiente</button></div>`;
    out.appendChild(cardEl);
    cardEl.querySelector('#flip').onclick = ()=>{ const f=cardEl.querySelector('.front'); const b=cardEl.querySelector('.back'); if(b.style.display==='none'){b.style.display='block'; f.style.display='none'} else {b.style.display='none'; f.style.display='block'} };
    cardEl.querySelector('#next').onclick = ()=>{ idx++; if(idx>=cards.length) idx=0; cardEl.querySelector('.front').textContent = cards[idx].front; cardEl.querySelector('.back').textContent = cards[idx].back; cardEl.querySelector('.front').style.display='block'; cardEl.querySelector('.back').style.display='none'; addXP(3);} ;
  }

  function openQuiz(){
    if(state.notes.length===0) return showToast('Crea una nota primero');
    const note = state.notes[state.notes.length-1]; const quiz = generateQuizFromNote(note,6); renderQuiz(quiz);
  }

  function renderQuiz(quiz){
    const out = el('study-content'); out.innerHTML=''; let score=0; let i=0;
    function showQ(){
      const q = quiz[i]; out.innerHTML = `<div class='q-card'><h3>Q${i+1}. ${q.q}</h3><div class='opts'>${q.options.map((o,idx)=>`<button class='opt' data-idx='${idx}'>${o}</button>`).join('')}</div></div>`;
      out.querySelectorAll('.opt').forEach(b=> b.onclick = (ev)=>{ const sel = Number(ev.target.dataset.idx); if(sel===q.answer){ score++; showToast('Correcto! +5xp'); addXP(5)} else showToast('Ups!'); i++; if(i<quiz.length) showQ(); else finish(); });
    }
    function finish(){ out.innerHTML = `<div class='result'><h3>Resultado: ${score}/${quiz.length}</h3><button id='done'>Finalizar</button></div>`; el('done').onclick=()=>{ showToast('Quiz finalizado'); addXP(score*2); } }
    showQ();
  }

  function startExam(){
    if(state.notes.length===0) return showToast('Crea una nota primero');
    const note = state.notes[state.notes.length-1]; const quiz = generateQuizFromNote(note,10);
    renderExam(quiz, 10*60);
  }

  function renderExam(quiz, seconds){
    const out = el('study-content'); out.innerHTML=''; let remaining = seconds; let i=0; let score=0; const timerEl = document.createElement('div'); timerEl.className='exam-timer'; out.appendChild(timerEl);
    const qEl = document.createElement('div'); qEl.className='exam-q'; out.appendChild(qEl);
    function tick(){ timerEl.textContent = `Tiempo restante: ${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`; if(remaining<=0){ finish(); return } remaining--; }
    const tInt = setInterval(tick,1000); tick();
    function showQ(){
      const q = quiz[i]; qEl.innerHTML = `<h3>Q${i+1}. ${q.q}</h3><div class='opts'>${q.options.map((o,idx)=>`<button class='opt' data-idx='${idx}'>${o}</button>`).join('')}</div>`;
      qEl.querySelectorAll('.opt').forEach(b=> b.onclick = (ev)=>{ const sel = Number(ev.target.dataset.idx); if(sel===q.answer) score++; i++; if(i<quiz.length) showQ(); else finish(); });
    }
    function finish(){ clearInterval(tInt); out.innerHTML = `<div class='result'><h3>Examen terminado: ${score}/${quiz.length}</h3><button id='exam-done'>Cerrar</button></div>`; el('exam-done').onclick = ()=> showToast('Buen trabajo!'); addXP(score*3); }
    showQ();
  }

  // --- Gamification ---
  function addXP(n){ state.profile.xp = (state.profile.xp||0) + n; // level up every 100 xp
    const lvl = Math.floor(state.profile.xp/100)+1; if(lvl>state.profile.level){ state.profile.level = lvl; showToast(`Subiste a nivel ${lvl}! 🎉`, 3000) }
    renderProfile(); save();
  }

  // --- UI interactions ---
  function switchView(name){ $$('.view').forEach(v=> v.classList.remove('active')); el(name).classList.add('active'); $$('.nav-btn').forEach(b=> b.classList.toggle('active', b.dataset.view===name)); }

  function filterBySubject(id){ // simple filter
    const list = state.notes.filter(n=> n.subjectId===id); el('notes-list').innerHTML=''; list.slice().reverse().forEach(n=>{ const d=document.createElement('div'); d.className='note-item'; d.innerHTML=`<div><strong>${n.title||'Sin título'}</strong></div><div><button class='btn small'>Abrir</button></div>`; d.querySelector('button').onclick=()=>openNote(n.id); el('notes-list').appendChild(d)});
  }

  // --- Event wiring ---
  function wire(){
    // nav
    $$('.nav-btn').forEach(b=> b.onclick = ()=> switchView(b.dataset.view));
    el('add-subject').onclick = addSubject; el('new-note').onclick=newNote; el('save-note').onclick=saveNote; el('generate-flashcards').onclick=openFlashcards; el('study-flashcards').onclick=openFlashcards; el('study-quiz').onclick=openQuiz; el('study-exam').onclick=startExam; el('start-exam').onclick=startExam;

    el('insert-code').onclick = ()=>{ const sel = window.getSelection(); const pre = document.createElement('pre'); pre.textContent = '// código'; el('editor').appendChild(pre); };
    el('toggle-theme').onclick = ()=>{ document.documentElement.classList.toggle('light'); }
    el('lofi-toggle').onclick = ()=>{ const audio = el('lofi-audio'); if(!audio.src){ audio.src='https://cdn.simplecast.com/audio/lofi/lofi-sample.mp3'; audio.play(); el('lofi-toggle').textContent='🔊' } else if(audio.paused){ audio.play(); el('lofi-toggle').textContent='🔊' } else { audio.pause(); el('lofi-toggle').textContent='🎧' } };
    // abrir en navegador (nuevo tab) — usa origin si está servido, si no fallback a localhost
    el('open-browser').onclick = ()=>{
      const origin = (location && location.origin) ? location.origin : 'http://localhost:8000';
      const url = origin.endsWith('/') ? origin + 'index.html' : origin + '/index.html';
      window.open(url, '_blank');
    };

    // toolbar commands
    $$('.toolbar button[data-cmd]').forEach(b=> b.onclick = ()=>{
      const cmd = b.dataset.cmd; if(cmd==='bold') document.execCommand('bold'); if(cmd==='italic') document.execCommand('italic'); if(cmd==='ul') document.execCommand('insertUnorderedList'); if(cmd==='insert-image'){ const url = prompt('URL de la imagen'); if(url) document.execCommand('insertImage', false, url); } if(cmd==='highlight'){ document.execCommand('backColor', false, 'yellow'); }
    });

    el('search').addEventListener('input', (e)=>{ const q=e.target.value.toLowerCase(); const matches = state.notes.filter(n=> (n.title||'').toLowerCase().includes(q) || (n.content||'').toLowerCase().includes(q) || (n.tags||[]).join(',').toLowerCase().includes(q)); el('notes-list').innerHTML=''; matches.slice().reverse().forEach(n=>{ const d=document.createElement('div'); d.className='note-item'; d.innerHTML=`<div><strong>${n.title||'Sin título'}</strong><div class="muted">${n.subjectName||'General'}</div></div><div><button class='btn small'>Abrir</button></div>`; d.querySelector('button').onclick=()=>openNote(n.id); el('notes-list').appendChild(d)});
    });
  }

  // --- Init ---
  function init(){ load(); renderSubjects(); renderNotesList(); renderProfile(); wire(); // small demo content if empty
    if(state.notes.length===0){ state.notes.push({id:uid(),title:'Apuntes de Biología: Célula', content:'La célula: es la unidad básica de la vida. Núcleo: contiene el ADN. Membrana: regula el intercambio.', subjectId:'gen',tags:['biología','célula'], created:Date.now(), subjectName:'General'}); save(); renderNotesList(); }
  }

  init();

  // Expose for testing
  window._ss = {state, save, load};
})();
