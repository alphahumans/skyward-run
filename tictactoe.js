(function () {
  var cells = document.querySelectorAll('.cell');
  var status = document.getElementById('status');
  var engineStatus = document.getElementById('engine-status');
  var undoButton = document.getElementById('undo');
  var opponentSelect = document.getElementById('opponent');
  var panel = document.getElementById('trainer');
  var scrim = document.getElementById('scrim');
  var openLab = document.getElementById('open-lab');
  var closeLab = document.getElementById('close-lab');
  var startButton = document.getElementById('start-training');
  var pauseButton = document.getElementById('pause-training');
  var playModelButton = document.getElementById('play-model');
  var gameCountInput = document.getElementById('game-count');
  var progressFill = document.getElementById('progress-fill');
  var progressText = document.getElementById('progress-text');
  var exampleCount = document.getElementById('example-count');
  var modelState = document.getElementById('model-state');
  var modelDot = document.querySelector('.model-dot');
  var board = [0,0,0,0,0,0,0,0,0];
  var history = [];
  var done = false;
  var busy = false;
  var training = false;
  var trainingGoal = 500;
  var net = null;
  var completedGames = 0;
  var examplesSeen = 0;
  var wasmBestMove = null;
  var lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  var hiddenCount = 8;
  var cookieName = 'perfectly_drawn_model';

  function outcome(state) {
    var i, line, sum;
    for (i=0;i<lines.length;i++) {
      line=lines[i]; sum=state[line[0]]+state[line[1]]+state[line[2]];
      if (sum===3 || sum===-3) return sum;
    }
    for (i=0;i<9;i++) if (!state[i]) return 0;
    return 2;
  }

  /* Scores are from X's point of view: X maximizes, O minimizes. */
  function search(state, turn, depth) {
    var result=outcome(state), i, score, best=turn===1?-100:100;
    if (result===1) return 10-depth;
    if (result===-1) return depth-10;
    if (result===2) return 0;
    for (i=0;i<9;i++) if (!state[i]) {
      state[i]=turn;
      score=search(state,-turn,depth+1);
      state[i]=0;
      if (turn===1 ? score>best : score<best) best=score;
    }
    return best;
  }

  function perfectMove(state, side) {
    var x=0, o=0, i, score, best=side===1?-100:100, move=-1;
    if (wasmBestMove) {
      for (i=0;i<9;i++) {
        if (state[i]===1) x|=1<<i;
        else if (state[i]===-1) o|=1<<i;
      }
      return wasmBestMove(x,o,side===1?1:0);
    }
    for (i=0;i<9;i++) if (!state[i]) {
      state[i]=side;
      score=search(state,-side,1);
      state[i]=0;
      if (move<0 || (side===1 ? score>best : score<best)) { best=score; move=i; }
    }
    return move;
  }

  function sigmoidTanh(value) {
    if (Math.tanh) return Math.tanh(value);
    var e=Math.exp(2*value);
    return (e-1)/(e+1);
  }

  function makeNetwork() {
    var model={w1:[],b1:[],w2:[],b2:[]}, i;
    for (i=0;i<9*hiddenCount;i++) model.w1.push((Math.random()*2-1)*0.22);
    for (i=0;i<hiddenCount;i++) model.b1.push((Math.random()*2-1)*0.08);
    for (i=0;i<9*hiddenCount;i++) model.w2.push((Math.random()*2-1)*0.22);
    for (i=0;i<9;i++) model.b2.push(0);
    return model;
  }

  function encodeState(state, side) {
    var input=[], i;
    for (i=0;i<9;i++) input.push(state[i]===side?1:(state[i]===-side?-1:0));
    return input;
  }

  function forward(model, input) {
    var hidden=[], logits=[], i, j, total, max=-Infinity, sum=0, probabilities=[];
    for (i=0;i<hiddenCount;i++) {
      total=model.b1[i];
      for (j=0;j<9;j++) total+=model.w1[i*9+j]*input[j];
      hidden[i]=sigmoidTanh(total);
    }
    for (i=0;i<9;i++) {
      total=model.b2[i];
      for (j=0;j<hiddenCount;j++) total+=model.w2[i*hiddenCount+j]*hidden[j];
      logits[i]=total;
      if (total>max) max=total;
    }
    for (i=0;i<9;i++) { probabilities[i]=Math.exp(logits[i]-max); sum+=probabilities[i]; }
    for (i=0;i<9;i++) probabilities[i]/=sum;
    return {hidden:hidden,probabilities:probabilities};
  }

  function networkMove(state, side, explore) {
    var input=encodeState(state,side), pass=forward(net,input), i, best=-1, bestScore=-Infinity;
    if (explore && Math.random()<0.16) {
      var open=[];
      for (i=0;i<9;i++) if (!state[i]) open.push(i);
      return open[Math.floor(Math.random()*open.length)];
    }
    for (i=0;i<9;i++) if (!state[i] && pass.probabilities[i]>bestScore) {
      bestScore=pass.probabilities[i]; best=i;
    }
    return best;
  }

  function trainExample(state, side, target) {
    var input=encodeState(state,side), epoch, pass, delta, hiddenDelta, i, j, k, total;
    for (epoch=0;epoch<2;epoch++) {
      pass=forward(net,input); delta=[]; hiddenDelta=[];
      for (i=0;i<9;i++) delta[i]=pass.probabilities[i]-(i===target?1:0);
      for (j=0;j<hiddenCount;j++) {
        total=0;
        for (i=0;i<9;i++) total+=delta[i]*net.w2[i*hiddenCount+j];
        hiddenDelta[j]=total*(1-pass.hidden[j]*pass.hidden[j]);
      }
      for (i=0;i<9;i++) {
        for (j=0;j<hiddenCount;j++) net.w2[i*hiddenCount+j]-=0.14*delta[i]*pass.hidden[j];
        net.b2[i]-=0.14*delta[i];
      }
      for (j=0;j<hiddenCount;j++) {
        for (k=0;k<9;k++) net.w1[j*9+k]-=0.08*hiddenDelta[j]*input[k];
        net.b1[j]-=0.08*hiddenDelta[j];
      }
    }
  }

  function loadCookie() {
    var all=document.cookie?document.cookie.split(';'):[], i, pair, text, saved;
    for (i=0;i<all.length;i++) {
      pair=all[i].replace(/^\s+/, '').split('=');
      if (pair[0]!==cookieName) continue;
      try {
        text=decodeURIComponent(pair.slice(1).join('=')); saved=JSON.parse(text);
        if (saved.v===1 && saved.net && saved.net.w1.length===9*hiddenCount && saved.net.w2.length===9*hiddenCount) {
          net=saved.net; completedGames=saved.games||0; examplesSeen=saved.examples||0; return;
        }
      } catch (ignore) {}
    }
  }

  function saveCookie() {
    if (!net) return false;
    var value=encodeURIComponent(JSON.stringify({v:1,net:net,games:completedGames,examples:examplesSeen}));
    document.cookie=cookieName+'='+value+'; max-age=31536000; path=/; SameSite=Lax';
    return document.cookie.indexOf(cookieName+'=')!==-1;
  }

  function updateTrainingUI(message) {
    var goal=Math.max(1,parseInt(gameCountInput.value,10)||500), ratio=Math.min(1,completedGames/goal);
    progressFill.style.width=(ratio*100)+'%';
    progressText.textContent=completedGames+' / '+goal+' games';
    exampleCount.textContent=examplesSeen+' move examples';
    startButton.disabled=training;
    pauseButton.disabled=!training;
    pauseButton.textContent=training?'Pause':'Paused';
    modelDot.className='model-dot'+(training?' busy':(completedGames?' ready':''));
    modelState.textContent=training?'Training…':(completedGames?completedGames+' games learned':'Not trained yet');
    playModelButton.disabled=!completedGames || training;
    opponentSelect.options[1].disabled=!completedGames;
    opponentSelect.options[1].text=completedGames?'Trained neural model ('+completedGames+' games)':'Neural model (train first)';
    if (message) modelState.textContent=message;
  }

  function trainOneGame() {
    var state=[0,0,0,0,0,0,0,0,0], turn=1, result=0, target, action, snapshot, attempts=0;
    while (!result && attempts<9) {
      if (turn===1) {
        action=perfectMove(state,1);
        if (action<0) break;
        state[action]=1; turn=-1;
      } else {
        target=perfectMove(state,-1);
        if (target<0) break;
        snapshot=state.slice();
        trainExample(snapshot,-1,target);
        examplesSeen++;
        action=networkMove(state,-1,true);
        if (action<0) action=target;
        state[action]=-1; turn=1;
      }
      result=outcome(state); attempts++;
    }
    completedGames++;
  }

  function trainBatch() {
    var count=0;
    if (!training) return;
    while (training && count<6 && completedGames<trainingGoal) { trainOneGame(); count++; }
    saveCookie();
    updateTrainingUI();
    if (completedGames>=trainingGoal) {
      training=false; saveCookie(); updateTrainingUI('Training complete · saved on this device'); return;
    }
    if (training) window.setTimeout(trainBatch,0);
  }

  function startTraining() {
    if (!net) net=makeNetwork();
    trainingGoal=Math.max(1,Math.min(50000,parseInt(gameCountInput.value,10)||500));
    gameCountInput.value=trainingGoal;
    if (trainingGoal<=completedGames) { updateTrainingUI('Already trained through that many games'); return; }
    training=true; updateTrainingUI('Training…'); window.setTimeout(trainBatch,0);
  }

  function pauseTraining() {
    if (!training) return;
    training=false;
    var saved=saveCookie();
    updateTrainingUI(saved?'Paused · weights saved':'Paused · cookie storage unavailable');
  }

  function setStatus(text) { status.textContent=text; }
  function currentOpponentName() { return opponentSelect.value==='model'?'neural model':'perfect engine'; }
  function render(winningLine) {
    var i, symbol, labels=['Top left','Top middle','Top right','Middle left','Center','Middle right','Bottom left','Bottom middle','Bottom right'];
    for (i=0;i<9;i++) {
      symbol=board[i]===1?'X':(board[i]===-1?'O':'');
      cells[i].textContent=symbol;
      cells[i].className='cell'+(symbol?' '+symbol.toLowerCase():'')+(winningLine&&winningLine.indexOf(i)!==-1?' winner':'');
      cells[i].disabled=!!board[i]||done||busy;
      cells[i].setAttribute('aria-label',labels[i]+(symbol?', '+symbol:', empty'));
    }
    undoButton.disabled=history.length===0||busy;
  }
  function winningCells() {
    var i, line, sum;
    for (i=0;i<lines.length;i++) { line=lines[i];sum=board[line[0]]+board[line[1]]+board[line[2]];if(sum===3||sum===-3)return line; }
    return null;
  }
  function finish(result) {
    done=true;
    if (result===1) { setStatus('You won this game.'); document.getElementById('wins').textContent=+document.getElementById('wins').textContent+1; }
    else if (result===-1) { setStatus('The '+currentOpponentName()+' wins this one.'); document.getElementById('losses').textContent=+document.getElementById('losses').textContent+1; }
    else { setStatus('A perfect draw. Play again?'); document.getElementById('draws').textContent=+document.getElementById('draws').textContent+1; }
    render(result===1||result===-1?winningCells():null);
  }
  function makeOpponentMove() {
    var move, result;
    busy=true; setStatus(opponentSelect.value==='model'?'Neural model is thinking…':'Engine is thinking…'); render(null);
    window.setTimeout(function () {
      if (opponentSelect.value==='model' && net) move=networkMove(board,-1,false);
      else move=perfectMove(board,-1);
      if (move>=0) board[move]=-1;
      busy=false; result=outcome(board);
      if (result) finish(result); else { setStatus('Your move — pick a square.'); render(null); }
    },35);
  }
  function play(index) {
    var result;
    if (done||busy||board[index]) return;
    history.push(board.slice()); board[index]=1; result=outcome(board);
    if (result) { finish(result); return; }
    makeOpponentMove();
  }
  function newGame() {
    board=[0,0,0,0,0,0,0,0,0]; history=[]; done=false; busy=false;
    setStatus('Your move — pick a square.'); render(null);
  }
  function toggleLab(open) {
    if (open) {
      panel.classList.add('open'); scrim.hidden=false; window.setTimeout(function(){scrim.classList.add('show');},10);
      panel.setAttribute('aria-hidden','false');openLab.setAttribute('aria-expanded','true');closeLab.focus();
    } else {
      panel.classList.remove('open');scrim.classList.remove('show');
      window.setTimeout(function(){scrim.hidden=true;},300);
      panel.setAttribute('aria-hidden','true');openLab.setAttribute('aria-expanded','false');openLab.focus();
    }
  }

  for (var c=0;c<cells.length;c++) (function (button) {
    button.addEventListener('click',function(){play(+button.getAttribute('data-cell'));});
  }(cells[c]));
  document.getElementById('new-game').addEventListener('click',newGame);
  undoButton.addEventListener('click',function(){if(!history.length||busy)return;board=history.pop();done=false;setStatus('Your move — pick a square.');render(null);});
  opponentSelect.addEventListener('change',function(){newGame();});
  openLab.addEventListener('click',function(){toggleLab(true);});
  closeLab.addEventListener('click',function(){toggleLab(false);});
  scrim.addEventListener('click',function(){toggleLab(false);});
  document.addEventListener('keydown',function(event){if(event.key==='Escape'&&panel.classList.contains('open'))toggleLab(false);});
  startButton.addEventListener('click',startTraining);
  pauseButton.addEventListener('click',pauseTraining);
  playModelButton.addEventListener('click',function(){
    opponentSelect.value='model'; newGame(); toggleLab(false); setStatus('Playing against your trained neural model. Your move.');
  });

  loadCookie();
  updateTrainingUI();
  render(null);
  if (typeof WebAssembly!=='undefined' && window.fetch) {
    fetch('engine/minimax.wasm').then(function(response){if(!response.ok)throw new Error('WASM unavailable');return response.arrayBuffer();})
      .then(function(bytes){return WebAssembly.instantiate(bytes,{});})
      .then(function(result){wasmBestMove=result.instance.exports.best_move;engineStatus.textContent='WASM perfect engine';})
      .catch(function(){engineStatus.textContent='JavaScript perfect engine';});
  } else engineStatus.textContent='JavaScript perfect engine';
}());
