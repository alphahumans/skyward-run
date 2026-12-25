(function () {
  var cells=document.querySelectorAll('.cell');
  var status=document.getElementById('status');
  var engineStatus=document.getElementById('engine-status');
  var undoButton=document.getElementById('undo');
  var opponentSelect=document.getElementById('opponent');
  var panel=document.getElementById('trainer');
  var scrim=document.getElementById('scrim');
  var openLab=document.getElementById('open-lab');
  var closeLab=document.getElementById('close-lab');
  var modelSelect=document.getElementById('model-select');
  var modelNameInput=document.getElementById('model-name');
  var createModelButton=document.getElementById('create-model');
  var startButton=document.getElementById('start-training');
  var pauseButton=document.getElementById('pause-training');
  var playModelButton=document.getElementById('play-model');
  var gameCountInput=document.getElementById('game-count');
  var progressFill=document.getElementById('progress-fill');
  var progressText=document.getElementById('progress-text');
  var exampleCount=document.getElementById('example-count');
  var modelState=document.getElementById('model-state');
  var activeModelTitle=document.getElementById('active-model-title');
  var modelDot=document.querySelector('.model-dot');
  var playerView=document.getElementById('player-view');
  var arenaView=document.getElementById('arena-view');
  var playTab=document.getElementById('play-tab');
  var arenaTab=document.getElementById('arena-tab');
  var arenaLive=document.getElementById('arena-live');
  var arenaCells=document.querySelectorAll('.arena-cell');
  var arenaA=document.getElementById('arena-a');
  var arenaB=document.getElementById('arena-b');
  var arenaLearn=document.getElementById('arena-learn');
  var arenaCount=document.getElementById('arena-count');
  var arenaStart=document.getElementById('arena-start');
  var arenaPause=document.getElementById('arena-pause');
  var arenaProgress=document.getElementById('arena-progress');
  var arenaLearningStatus=document.getElementById('arena-learning-status');
  var arenaTurn=document.getElementById('arena-turn');
  var arenaAWins=document.getElementById('arena-a-wins');
  var arenaBWins=document.getElementById('arena-b-wins');
  var arenaDraws=document.getElementById('arena-draws');
  var arenaALabel=document.getElementById('arena-a-label');
  var arenaBLabel=document.getElementById('arena-b-label');
  var board=[0,0,0,0,0,0,0,0,0];
  var history=[];
  var done=false;
  var busy=false;
  var training=false;
  var trainingGoal=0;
  var trainingModelId='';
  var arenaRunning=false;
  var arenaSession=false;
  var arenaGoal=25;
  var arenaCompleted=0;
  var arenaScoreA=0;
  var arenaScoreB=0;
  var arenaScoreDraw=0;
  var arenaBoard=[0,0,0,0,0,0,0,0,0];
  var arenaTurnSide=1;
  var arenaLearned={};
  var arenaSamplesA=0;
  var arenaSamplesB=0;
  var arenaDelay=420;
  var models=[];
  var activeModelId='';
  var wasmBestMove=null;
  var wasmModule=null;
  var wasmNNReady=false;
  var wasmActiveModelId='';
  var savedScrollY=0;
  var hiddenCount=8;
  var weightCount=9*hiddenCount*2+hiddenCount+9;
  var indexCookie='pd_model_index';
  var legacyCookie='perfectly_drawn_model';
  var lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

  function getModel(id) {
    var i;
    for (i=0;i<models.length;i++) if (models[i].id===id) return models[i];
    return null;
  }
  function activeModel() { return getModel(activeModelId); }
  function modelLabel(id) { var model=getModel(id);return model?model.name:'Perfect engine'; }
  function getCookie(name) {
    var all=document.cookie?document.cookie.split(';'):[], i, pair;
    for (i=0;i<all.length;i++) {
      pair=all[i].replace(/^\s+/, '').split('=');
      if (pair[0]===name) return decodeURIComponent(pair.slice(1).join('='));
    }
    return null;
  }
  function setCookie(name,value) {
    document.cookie=name+'='+encodeURIComponent(value)+'; max-age=31536000; path=/; SameSite=Lax';
    return document.cookie.indexOf(name+'=')!==-1;
  }
  function newNetwork() {
    var model={w1:[],b1:[],w2:[],b2:[]}, i;
    for (i=0;i<9*hiddenCount;i++) model.w1.push((Math.random()*2-1)*0.22);
    for (i=0;i<hiddenCount;i++) model.b1.push((Math.random()*2-1)*0.08);
    for (i=0;i<9*hiddenCount;i++) model.w2.push((Math.random()*2-1)*0.22);
    for (i=0;i<9;i++) model.b2.push(0);
    return model;
  }
  function flattenNetwork(model) { return model.w1.concat(model.b1,model.w2,model.b2); }
  function unflattenNetwork(values) {
    var model={w1:[],b1:[],w2:[],b2:[]}, i=0;
    model.w1=values.slice(i,i+9*hiddenCount);i+=9*hiddenCount;
    model.b1=values.slice(i,i+hiddenCount);i+=hiddenCount;
    model.w2=values.slice(i,i+9*hiddenCount);i+=9*hiddenCount;
    model.b2=values.slice(i,i+9);
    return model;
  }
  function readWasmNetwork() {
    var values=[], i;
    for (i=0;i<wasmModule.nn_weight_count();i++) values.push(wasmModule.nn_get_weight(i));
    return unflattenNetwork(values);
  }
  function writeWasmNetwork(model) {
    var values=flattenNetwork(model), i;
    for (i=0;i<values.length;i++) wasmModule.nn_set_weight(i,values[i]);
  }
  function syncWasmModel() {
    var model;
    if (!wasmNNReady || !wasmActiveModelId) return;
    model=getModel(wasmActiveModelId);
    if (model) model.net=readWasmNetwork();
  }
  function activateModel(model) {
    if (!wasmNNReady || !model || wasmActiveModelId===model.id) return;
    syncWasmModel();
    writeWasmNetwork(model.net);
    wasmActiveModelId=model.id;
  }
  function createModel(name,net,games,examples,id) {
    var clean=(name||'').replace(/^\s+|\s+$/g,'').slice(0,32);
    if (!clean || clean==='New model') clean='Model '+(models.length+1);
    id=id||('m'+(new Date().getTime().toString(36))+(Math.floor(Math.random()*10000).toString(36)));
    var model={id:id,name:clean,net:net||newNetwork(),games:games||0,examples:examples||0};
    models.push(model);activeModelId=id;renderModelLists();modelSelect.value=id;updateTrainingUI();saveAllModels();
    return model;
  }
  function loadModels() {
    var raw=getCookie(indexCookie), data, i, metadata, weights, legacy;
    if (raw) {
      try {
        data=JSON.parse(raw);
        if (data && data.v===1 && data.models) {
          for (i=0;i<data.models.length;i++) {
            metadata=data.models[i];weights=getCookie('pd_weights_'+metadata.id);
            if (!weights) continue;
            try { weights=JSON.parse(weights); } catch (ignoreWeight) { weights=null; }
            if (weights && weights.length===weightCount) models.push({id:metadata.id,name:metadata.name,net:unflattenNetwork(weights),games:metadata.games||0,examples:metadata.examples||0});
          }
          activeModelId=getModel(data.active)?data.active:(models.length?models[0].id:'');
        }
      } catch (ignoreIndex) {}
    }
    if (!models.length) {
      legacy=getCookie(legacyCookie);
      if (legacy) {
        try {
          data=JSON.parse(legacy);
          if (data.net && data.net.w1 && data.net.w1.length===9*hiddenCount) createModel('Imported model',data.net,data.games||0,data.examples||0,'m_imported');
        } catch (ignoreLegacy) {}
      }
    }
    renderModelLists();
  }
  function saveAllModels() {
    var i, model, metadata=[];
    syncWasmModel();
    for (i=0;i<models.length;i++) {
      model=models[i];
      setCookie('pd_weights_'+model.id,JSON.stringify(flattenNetwork(model.net)));
      metadata.push({id:model.id,name:model.name,games:model.games,examples:model.examples});
    }
    setCookie(indexCookie,JSON.stringify({v:1,active:activeModelId,models:metadata}));
  }

  function outcome(state) {
    var i, line, a, b, c, empty=false;
    for (i=0;i<lines.length;i++) {
      line=lines[i];a=state[line[0]];b=state[line[1]];c=state[line[2]];
      if (a!==0 && a===b && b===c) return a;
    }
    for (i=0;i<9;i++) if (!state[i]) { empty=true;break; }
    return empty?0:2;
  }
  /* X maximizes this score; O minimizes it. */
  function search(state,turn,depth) {
    var result=outcome(state),i,score,best=turn===1?-100:100;
    if (result===1) return 10-depth;
    if (result===-1) return depth-10;
    if (result===2) return 0;
    for (i=0;i<9;i++) if (!state[i]) {
      state[i]=turn;score=search(state,-turn,depth+1);state[i]=0;
      if (turn===1?score>best:score<best) best=score;
    }
    return best;
  }
  function masksFor(state) {
    var x=0,o=0,i;
    for (i=0;i<9;i++) { if (state[i]===1) x|=1<<i;else if (state[i]===-1) o|=1<<i; }
    return {x:x,o:o};
  }
  function perfectMove(state,side) {
    var mask,x=0,o=0,i,score,best=side===1?-100:100,move=-1;
    if (wasmBestMove) {
      mask=masksFor(state);x=mask.x;o=mask.o;
      return wasmBestMove(x,o,side===1?1:0);
    }
    for (i=0;i<9;i++) if (!state[i]) {
      state[i]=side;score=search(state,-side,1);state[i]=0;
      if (move<0 || (side===1?score>best:score<best)) { best=score;move=i; }
    }
    return move;
  }
  function encodeState(state,side) {
    var input=[],i;
    for (i=0;i<9;i++) input.push(state[i]===side?1:(state[i]===-side?-1:0));
    return input;
  }
  function tanhFast(value) {
    var x2;
    if (value>3) return 0.995;
    if (value<-3) return -0.995;
    x2=value*value;
    return value*(27+x2)/(27+9*x2);
  }
  function forward(model,input) {
    var hidden=[],output=[],i,j,total;
    for (i=0;i<hiddenCount;i++) {
      total=model.b1[i];for (j=0;j<9;j++) total+=model.w1[i*9+j]*input[j];hidden[i]=tanhFast(total);
    }
    for (i=0;i<9;i++) {
      total=model.b2[i];for (j=0;j<hiddenCount;j++) total+=model.w2[i*hiddenCount+j]*hidden[j];output[i]=tanhFast(total);
    }
    return {hidden:hidden,output:output};
  }
  function networkMove(model,state,side,explore) {
    var mask,i,pass,input,best=-1,bestValue=-Infinity,open=[];
    if (!model) return perfectMove(state,side);
    for (i=0;i<9;i++) if (!state[i]) open.push(i);
    if (!open.length) return -1;
    if (explore && Math.random()<0.16) return open[Math.floor(Math.random()*open.length)];
    if (wasmNNReady) {
      activateModel(model);mask=masksFor(state);
      return wasmModule.nn_predict(mask.x,mask.o,side===1?1:0);
    }
    input=encodeState(state,side);pass=forward(model.net,input);
    for (i=0;i<9;i++) if (!state[i] && pass.output[i]>bestValue) { bestValue=pass.output[i];best=i; }
    return best;
  }
  function trainExample(model,state,side,target) {
    var mask,input,epoch,pass,delta,hiddenDelta,i,j,total,expected;
    if (!model || target<0) return;
    if (wasmNNReady) {
      activateModel(model);mask=masksFor(state);
      wasmModule.nn_train_position(mask.x,mask.o,side===1?1:0,target);
      return;
    }
    input=encodeState(state,side);
    for (epoch=0;epoch<2;epoch++) {
      pass=forward(model.net,input);delta=[];hiddenDelta=[];
      for (i=0;i<9;i++) { expected=i===target?1:-1;delta[i]=(pass.output[i]-expected)*(1-pass.output[i]*pass.output[i]); }
      for (j=0;j<hiddenCount;j++) {
        total=0;for (i=0;i<9;i++) total+=delta[i]*model.net.w2[i*hiddenCount+j];
        hiddenDelta[j]=total*(1-pass.hidden[j]*pass.hidden[j]);
      }
      for (i=0;i<9;i++) {
        for (j=0;j<hiddenCount;j++) model.net.w2[i*hiddenCount+j]-=0.14*delta[i]*pass.hidden[j];
        model.net.b2[i]-=0.14*delta[i];
      }
      for (j=0;j<hiddenCount;j++) {
        for (i=0;i<9;i++) model.net.w1[j*9+i]-=0.08*hiddenDelta[j]*input[i];
        model.net.b1[j]-=0.08*hiddenDelta[j];
      }
    }
  }

  function activeGameModel() { return getModel(opponentSelect.value); }
  function renderModelLists() {
    var selects=[modelSelect,opponentSelect,arenaA,arenaB],i,j,select,previous,option,model;
    for (i=0;i<selects.length;i++) {
      select=selects[i];previous=select.value;
      if (select===opponentSelect) select.innerHTML='<option value="engine">Perfect engine</option>';
      else select.innerHTML='';
      if (select===modelSelect && !models.length) { option=document.createElement('option');option.value='';option.textContent='No models yet';select.appendChild(option); }
      for (j=0;j<models.length;j++) {
        model=models[j];option=document.createElement('option');option.value=model.id;
        option.textContent=model.name+(model.games?' · '+model.games:' · untrained');
        if (select===opponentSelect && model.games<1) option.disabled=true;
        select.appendChild(option);
      }
      if (select===modelSelect) select.value=getModel(previous)?previous:activeModelId;
      else if (select===opponentSelect) select.value=(previous==='engine'||getModel(previous))?previous:'engine';
      else select.value=(previous==='engine'||getModel(previous))?previous:'engine';
    }
    updateArenaLabels();
  }
  function updateTrainingUI(message) {
    var model=activeModel(),goal=Math.max(1,parseInt(gameCountInput.value,10)||500),ratio=0;
    createModelButton.disabled=training;
    modelSelect.disabled=training;
    startButton.disabled=!model||training;
    pauseButton.disabled=!training;
    pauseButton.textContent=training?'Pause':'Paused';
    if (!model) {
      activeModelTitle.textContent='No model selected';modelState.textContent='Create a model to begin';
      progressText.textContent='0 / '+goal+' games';exampleCount.textContent='0 move examples';progressFill.style.width='0%';
      playModelButton.disabled=true;modelDot.className='model-dot';
      if (message) modelState.textContent=message;
      return;
    }
    ratio=Math.min(1,model.games/goal);
    activeModelTitle.textContent=model.name;
    modelState.textContent=training&&trainingModelId===model.id?'Training…':(model.games?model.games+' games learned':'Ready to train');
    progressText.textContent=model.games+' / '+goal+' games';exampleCount.textContent=model.examples+' move examples';
    progressFill.style.width=(ratio*100)+'%';playModelButton.disabled=!model.games||training;
    modelDot.className='model-dot'+(training&&trainingModelId===model.id?' busy':(model.games?' ready':''));
    if (message) modelState.textContent=message;
  }
  function createSelectedModel() {
    var name=modelNameInput.value;createModel(name);modelNameInput.value='';
  }
  function changeActiveModel() {
    syncWasmModel();activeModelId=modelSelect.value;updateTrainingUI();
  }

  function trainGame(model) {
    var state=[0,0,0,0,0,0,0,0,0],turn=1,result=0,target,action,snapshot,plies=0;
    while (!result && plies<9) {
      if (turn===1) { action=perfectMove(state,1);if (action<0) break;state[action]=1;turn=-1; }
      else {
        target=perfectMove(state,-1);if (target<0) break;
        snapshot=state.slice();trainExample(model,snapshot,-1,target);model.examples++;
        action=networkMove(model,state,-1,true);if (action<0) action=target;
        state[action]=-1;turn=1;
      }
      result=outcome(state);plies++;
    }
    model.games++;
  }
  function trainBatch() {
    var model=getModel(trainingModelId),count=0;
    if (!training || !model) return;
    while (training && count<8 && model.games<trainingGoal) { trainGame(model);count++; }
    updateTrainingUI();renderModelLists();saveAllModels();
    if (model.games>=trainingGoal) {
      training=false;renderModelLists();updateTrainingUI('Training complete · weights saved in a cookie');saveAllModels();return;
    }
    if (training) window.setTimeout(trainBatch,0);
  }
  function startTraining() {
    var model=activeModel(),goal;
    if (!model) return;
    goal=Math.max(1,Math.min(50000,parseInt(gameCountInput.value,10)||500));
    gameCountInput.value=goal;
    if (goal<=model.games) { updateTrainingUI('Already trained through that many games');return; }
    trainingGoal=goal;trainingModelId=model.id;training=true;updateTrainingUI('Training…');window.setTimeout(trainBatch,0);
  }
  function pauseTraining() {
    if (!training) return;
    training=false;saveAllModels();updateTrainingUI('Paused · weights saved in a cookie');
  }

  function updateOpponentScoreLabel() {
    var model=activeGameModel();document.querySelector('.score .engine span').textContent=model?model.name:'Engine';
  }
  function setStatus(text) { status.textContent=text; }
  function render(winningLine) {
    var i,symbol,labels=['Top left','Top middle','Top right','Middle left','Center','Middle right','Bottom left','Bottom middle','Bottom right'];
    for (i=0;i<9;i++) {
      symbol=board[i]===1?'X':(board[i]===-1?'O':'');
      cells[i].textContent=symbol;cells[i].className='cell'+(symbol?' '+symbol.toLowerCase():'')+(winningLine&&winningLine.indexOf(i)!==-1?' winner':'');
      cells[i].disabled=!!board[i]||done||busy;cells[i].setAttribute('aria-label',labels[i]+(symbol?', '+symbol:', empty'));
    }
    drawLine(document.getElementById('win-line'),winningLine);
    undoButton.disabled=history.length===0||busy;
  }
  function drawLine(bar,line) {
    var angle=0,width='72%';
    if (!bar || !line) { if (bar) bar.className='win-line';return; }
    if (line[0]===0&&line[1]===4&&line[2]===8) { angle=45;width='102%';bar.style.left='50%';bar.style.top='50%'; }
    else if (line[0]===2&&line[1]===4&&line[2]===6) { angle=-45;width='102%';bar.style.left='50%';bar.style.top='50%'; }
    else if (line[0]%3===line[1]%3&&line[1]%3===line[2]%3) { angle=90;width='72%';bar.style.left=(16.6667+(line[0]%3)*33.3333)+'%';bar.style.top='50%'; }
    else { bar.style.left='50%';bar.style.top=(16.6667+Math.floor(line[0]/3)*33.3333)+'%'; }
    bar.style.width=width;bar.style.transform='translate(-50%,-50%) rotate('+angle+'deg)';bar.className='win-line show';
  }
  function winningLine(state) {
    var i,line,a;
    for (i=0;i<lines.length;i++) { line=lines[i];a=state[line[0]];if (a!==0&&a===state[line[1]]&&a===state[line[2]]) return line; }
    return null;
  }
  function finish(result) {
    done=true;
    if (result===1) { setStatus('You won this game.');document.getElementById('wins').textContent=+document.getElementById('wins').textContent+1; }
    else if (result===-1) { setStatus('The '+(activeGameModel()?activeGameModel().name:'perfect engine')+' wins this one.');document.getElementById('losses').textContent=+document.getElementById('losses').textContent+1; }
    else if (result===2) { setStatus('A perfect draw. Play again?');document.getElementById('draws').textContent=+document.getElementById('draws').textContent+1; }
    render(winningLine(board));
  }
  function newGame() {
    board=[0,0,0,0,0,0,0,0,0];history=[];done=false;busy=false;updateOpponentScoreLabel();setStatus('Your move — pick a square.');render(null);
  }
  function opponentMove() {
    var model=activeGameModel(),move,result;
    busy=true;setStatus('Computer is thinking…');render(null);
    window.setTimeout(function () {
      if (opponentSelect.value!=='engine' && model) move=networkMove(model,board,-1,false);
      else move=perfectMove(board,-1);
      if (move>=0) board[move]=-1;
      busy=false;result=outcome(board);
      if (result) finish(result);else {setStatus('Your move — pick a square.');render(null);}
    },20);
  }
  function play(index) {
    var result;
    if (done||busy||board[index]) return;
    history.push(board.slice());board[index]=1;result=outcome(board);
    if (result) finish(result);else opponentMove();
  }

  function updateArenaLabels() {
    var hasNetwork=!!(getModel(arenaA.value)||getModel(arenaB.value));
    arenaALabel.textContent=modelLabel(arenaA.value)+' · A';arenaBLabel.textContent=modelLabel(arenaB.value)+' · B';
    arenaLearn.disabled=arenaRunning||!hasNetwork;
    if (!hasNetwork) arenaLearn.checked=false;
    arenaLearningStatus.textContent=arenaLearn.checked?'Learning on · A '+arenaSamplesA+' / B '+arenaSamplesB+' examples':'Learning off';
  }
  function updateArenaUI() {
    var target=Math.max(1,parseInt(arenaCount.value,10)||25);
    arenaProgress.textContent=arenaCompleted+' / '+(arenaSession?arenaGoal:target)+' matches';
    arenaStart.textContent=arenaRunning?'Arena running':(arenaSession?'Resume arena':'Start arena');
    arenaStart.disabled=arenaRunning;arenaPause.disabled=!arenaRunning;arenaPause.textContent='Pause';
    arenaTurn.textContent=arenaRunning?'Running':(arenaSession?'Paused':'Ready');
    arenaLearn.disabled=arenaRunning||!(getModel(arenaA.value)||getModel(arenaB.value));
    arenaA.disabled=arenaRunning;arenaB.disabled=arenaRunning;arenaCount.disabled=arenaSession;
    arenaLearningStatus.textContent=arenaLearn.checked?'Learning on · A '+arenaSamplesA+' / B '+arenaSamplesB+' examples':'Learning off';
    arenaLive.hidden=!arenaRunning;arenaLive.textContent='● live';
    arenaAWins.textContent=arenaScoreA;arenaBWins.textContent=arenaScoreB;arenaDraws.textContent=arenaScoreDraw;
    arenaALabel.textContent=modelLabel(arenaA.value)+' · A';arenaBLabel.textContent=modelLabel(arenaB.value)+' · B';
  }
  function renderArena(line) {
    var i,symbol;
    for (i=0;i<9;i++) {
      symbol=arenaBoard[i]===1?'X':(arenaBoard[i]===-1?'O':'');arenaCells[i].textContent=symbol;
      arenaCells[i].className='arena-cell'+(symbol?' '+symbol.toLowerCase():'')+(line&&line.indexOf(i)!==-1?' winner':'');
    }
    drawLine(document.getElementById('arena-win-line'),line);updateArenaUI();
  }
  function noteArenaTeacher(model,state,side,target) {
    trainExample(model,state,side,target);model.examples++;
    arenaLearned[model.id]=true;
    if (side===1) arenaSamplesA++;else arenaSamplesB++;
    arenaLearningStatus.textContent='Learning on · A '+arenaSamplesA+' / B '+arenaSamplesB+' examples';
  }
  function finishArenaGame(result) {
    var i,model;
    if (result===1) arenaScoreA++;else if (result===-1) arenaScoreB++;else arenaScoreDraw++;
    for (i=0;i<models.length;i++) {
      model=models[i];
      if (arenaLearned[model.id]) model.games++;
    }
    arenaCompleted++;renderModelLists();saveAllModels();renderArena(winningLine(arenaBoard));
    if (arenaCompleted>=arenaGoal) {
      arenaRunning=false;arenaSession=false;arenaTurn.textContent='Finished';updateArenaUI();return;
    }
    arenaBoard=[0,0,0,0,0,0,0,0,0];arenaTurnSide=1;arenaLearned={};arenaSamplesA=0;arenaSamplesB=0;renderArena(null);
    if (arenaRunning) window.setTimeout(arenaStep,arenaDelay);
  }
  function arenaStep() {
    var side,actor,model,teacher,move,result;
    if (!arenaRunning) return;
    result=outcome(arenaBoard);
    if (result) { finishArenaGame(result);return; }
    side=arenaTurnSide;actor=side===1?arenaA.value:arenaB.value;model=getModel(actor);
    arenaTurn.textContent=(side===1?'A · X':'B · O')+' thinking';
    if (actor!=='engine' && model) {
      if (arenaLearn.checked) { teacher=perfectMove(arenaBoard,side);noteArenaTeacher(model,arenaBoard.slice(),side,teacher); }
      move=networkMove(model,arenaBoard,side,false);
    } else move=perfectMove(arenaBoard,side);
    if (move<0) { finishArenaGame(outcome(arenaBoard));return; }
    arenaBoard[move]=side;arenaTurnSide=-side;result=outcome(arenaBoard);
    renderArena(result?winningLine(arenaBoard):null);
    if (result) finishArenaGame(result);else window.setTimeout(arenaStep,arenaDelay);
  }
  function startArena() {
    if (arenaRunning) return;
    if (!arenaSession) {
      arenaGoal=Math.max(1,Math.min(50000,parseInt(arenaCount.value,10)||25));arenaCount.value=arenaGoal;
      arenaCompleted=0;arenaScoreA=0;arenaScoreB=0;arenaScoreDraw=0;arenaBoard=[0,0,0,0,0,0,0,0,0];arenaTurnSide=1;arenaLearned={};arenaSamplesA=0;arenaSamplesB=0;arenaSession=true;renderArena(null);
    }
    arenaRunning=true;updateArenaUI();window.setTimeout(arenaStep,arenaDelay);
  }
  function pauseArena() {
    if (!arenaRunning) return;
    arenaRunning=false;saveAllModels();updateArenaUI();
  }
  function selectMode(mode) {
    var isArena=mode==='arena';playerView.hidden=isArena;arenaView.hidden=!isArena;
    playTab.className='mode-tab'+(isArena?'':' active');arenaTab.className='mode-tab'+(isArena?' active':'');
    playTab.setAttribute('aria-selected',isArena?'false':'true');arenaTab.setAttribute('aria-selected',isArena?'true':'false');
    /* Keep the arena ticking when the player switches back to a one-player game. */
    if (!isArena) updateArenaUI();
  }
  function toggleLab(open) {
    if (open) {
      savedScrollY=window.pageYOffset||document.documentElement.scrollTop||0;
      document.body.classList.add('lab-open');document.body.style.position='fixed';document.body.style.top=(-savedScrollY)+'px';document.body.style.left='0';document.body.style.right='0';
      panel.classList.add('open');scrim.hidden=false;window.setTimeout(function(){scrim.classList.add('show');},10);
      panel.setAttribute('aria-hidden','false');openLab.setAttribute('aria-expanded','true');closeLab.focus();
    } else {
      panel.classList.remove('open');scrim.classList.remove('show');
      document.body.classList.remove('lab-open');document.body.style.position='';document.body.style.top='';document.body.style.left='';document.body.style.right='';window.scrollTo(0,savedScrollY);
      window.setTimeout(function(){scrim.hidden=true;},300);panel.setAttribute('aria-hidden','true');openLab.setAttribute('aria-expanded','false');openLab.focus();
    }
  }

  for (var c=0;c<cells.length;c++) (function(button){button.addEventListener('click',function(){play(+button.getAttribute('data-cell'));});}(cells[c]));
  document.getElementById('new-game').addEventListener('click',newGame);
  undoButton.addEventListener('click',function(){if(!history.length||busy)return;board=history.pop();done=false;setStatus('Your move — pick a square.');render(null);});
  opponentSelect.addEventListener('change',newGame);
  modelSelect.addEventListener('change',function(){syncWasmModel();activeModelId=modelSelect.value;updateTrainingUI();});
  createModelButton.addEventListener('click',function(){createModel(modelNameInput.value);modelNameInput.value='';});
  modelNameInput.addEventListener('keydown',function(event){if(event.key==='Enter')createModelButton.click();});
  startButton.addEventListener('click',startTraining);pauseButton.addEventListener('click',pauseTraining);
  playModelButton.addEventListener('click',function(){
    var model=activeModel();if(!model||!model.games)return;
    opponentSelect.value=model.id;selectMode('play');newGame();toggleLab(false);setStatus('Playing against '+model.name+'. Your move.');
  });
  openLab.addEventListener('click',function(){toggleLab(true);});closeLab.addEventListener('click',function(){toggleLab(false);});
  scrim.addEventListener('click',function(){toggleLab(false);});
  document.addEventListener('keydown',function(event){if(event.key==='Escape'&&panel.classList.contains('open'))toggleLab(false);});
  playTab.addEventListener('click',function(){selectMode('play');});arenaTab.addEventListener('click',function(){selectMode('arena');});
  arenaA.addEventListener('change',updateArenaUI);arenaB.addEventListener('change',updateArenaUI);
  arenaLearn.addEventListener('change',updateArenaUI);
  arenaStart.addEventListener('click',startArena);arenaPause.addEventListener('click',pauseArena);

  loadModels();renderModelLists();updateTrainingUI();updateArenaUI();render(null);renderArena(null);
  if (typeof WebAssembly!=='undefined' && window.fetch) {
    fetch('engine/minimax.wasm').then(function(response){if(!response.ok)throw new Error('WASM unavailable');return response.arrayBuffer();})
      .then(function(bytes){return WebAssembly.instantiate(bytes,{});})
      .then(function(result){
        wasmModule=result.instance.exports;wasmBestMove=wasmModule.best_move;wasmModule.nn_init((new Date().getTime()|0)>>>0);wasmNNReady=true;
        if (activeModel()) activateModel(activeModel());
        engineStatus.textContent='WASM minimax + neural trainer';updateTrainingUI();
      })
      .catch(function(){engineStatus.textContent='JavaScript fallback ready';});
  } else engineStatus.textContent='JavaScript fallback ready';
}());
