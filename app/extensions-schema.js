/* Data-only panel contracts shared by the host and browser. */
(function (root) {
  'use strict';
  const slug = /^[a-z][a-z0-9-]{0,47}$/;
  const types = ['text', 'notes', 'checklist', 'timer', 'calculator', 'converter', 'counter', 'table', 'form'];
  function object(value, keys) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !keys.includes(k))) throw Error('Unexpected fields. Use the supported panel blocks; scripts and permissions are not supported.');
  }
  function text(value, max, name, optional = false) {
    if (optional && value === undefined) return '';
    if (typeof value !== 'string' || value.length > max || (!optional && !value.trim())) throw Error(`Invalid ${name}.`);
    return value;
  }
  function number(value, low, high, name) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high) throw Error(`Invalid ${name}.`);
    return value;
  }
  function fields(block) {
    if (!Array.isArray(block.fields) || !block.fields.length || block.fields.length > 12) throw Error('A form needs 1–12 fields.');
    const ids = new Set();
    return block.fields.map(f => {
      object(f, ['id','type','label','options']);
      if (!slug.test(f.id) || ids.has(f.id)) throw Error('Form field ids must be unique.'); ids.add(f.id);
      if (!['text','number','select','checkbox'].includes(f.type)) throw Error('Form fields: text, number, select or checkbox.');
      const clean = {id:f.id, type:f.type, label:text(f.label,80,'field label')};
      if (f.type === 'select') {
        if (!Array.isArray(f.options) || !f.options.length || f.options.length > 20) throw Error('A select needs 1–20 choices.');
        clean.options = f.options.map(v => text(v,120,'choice'));
      } else if (f.options !== undefined) throw Error('Only select fields have options.');
      return clean;
    });
  }
  const placements=['left','right','home','chat','composer','page','toolbar'];
  const leftSections=['mascot','panels','projects','pinned','sessions'];
  const rightSections=['panels','permissions','tools','browser','creative','code','paid','providers','log'];
  const workspaceDefaults={
    leftWidth:248,rightWidth:294,contentWidth:880,density:'comfortable',font:'atelier',radius:12,
    accent:'#57e6d9',nightBase:'#080c12',dayBase:'#bfcec5',
    homeTitle:'',homeTagline:'At your command, My Lord.',homeDescription:'Choose a project and begin a conversation. Local tools follow your approval policy; selected context is sent only to the cloud model you choose.',
    showSearch:true,showQuickCards:true,showProjects:true,showPinned:true,showSessions:true,showPulse:true,
    companionOrder:'mascot-first',leftOrder:leftSections,rightOrder:rightSections,
    hiddenSections:[]
  };
  function workspace(input={}) {
    object(input,Object.keys(workspaceDefaults));const result={};
    for(const [key,low,high] of [['leftWidth',240,380],['rightWidth',260,440],['contentWidth',600,1440],['radius',4,20]]) result[key]=number(input[key]??workspaceDefaults[key],low,high,key);
    for(const [key,choices] of [['density',['compact','comfortable','spacious']],['font',['atelier','modern']],['companionOrder',['mascot-first','pulse-first']]]) {result[key]=input[key]??workspaceDefaults[key];if(!choices.includes(result[key]))throw Error('Invalid '+key);}
    for(const key of ['accent','nightBase','dayBase']) {result[key]=input[key]??workspaceDefaults[key];if(!/^#[a-f0-9]{6}$/i.test(result[key]))throw Error('Choose a six-digit color for '+key);}
    for(const [key,max] of [['homeTitle',80],['homeTagline',120],['homeDescription',500]]) result[key]=text(input[key]??workspaceDefaults[key],max,key,true);
    for(const key of ['showSearch','showQuickCards','showProjects','showPinned','showSessions','showPulse']) {result[key]=input[key]??workspaceDefaults[key];if(typeof result[key]!=='boolean')throw Error('Invalid '+key);}
    for(const [key,allowed] of [['leftOrder',leftSections],['rightOrder',rightSections]]) {const value=input[key]??allowed;if(!Array.isArray(value)||value.length!==allowed.length||new Set(value).size!==allowed.length||value.some(v=>!allowed.includes(v)))throw Error('Invalid section order.');result[key]=[...value];}
    const hidden=input.hiddenSections??[];if(!Array.isArray(hidden)||hidden.length>rightSections.length||new Set(hidden).size!==hidden.length||hidden.some(v=>!rightSections.includes(v)||v==='permissions'))throw Error('Unknown section. Permissions remain reachable.');result.hiddenSections=[...hidden];
    return result;
  }
  function validate(input) {
    object(input, ['schemaVersion', 'id', 'name', 'description', 'blocks', 'placement', 'workspace']);
    if (input.schemaVersion !== 1 || !slug.test(input.id)) throw Error('Use schemaVersion 1 and a short lowercase panel id.');
    if (!Array.isArray(input.blocks) || (!input.blocks.length && !input.workspace) || input.blocks.length > 8) throw Error('A panel needs 1–8 blocks.');
    const ids = new Set();
    const blocks = input.blocks.map(block => {
      if (!types.includes(block?.type)) throw Error('Supported blocks: ' + types.join(', ') + '.');
      const extras = { text:['text'], notes:['text'], checklist:['items'], timer:['minutes'], calculator:[], converter:[], counter:['initial','min','max','step'], table:['columns','rows'], form:['fields'] }[block.type];
      object(block, ['id','type','label',...extras]);
      if (!slug.test(block.id) || ids.has(block.id)) throw Error('Block ids must be unique lowercase names.'); ids.add(block.id);
      const clean = {id:block.id, type:block.type, label:text(block.label,80,'block label')};
      if (['text','notes'].includes(block.type)) clean.text = text(block.text,4000,'block text',true);
      if (block.type === 'checklist') {
        if (!Array.isArray(block.items) || block.items.length > 30) throw Error('Use at most 30 checklist items.');
        clean.items = block.items.map(item => text(item,240,'checklist item'));
      }
      if (block.type === 'timer') {
        if (!Number.isInteger(block.minutes) || block.minutes < 1 || block.minutes > 120) throw Error('Timer duration must be 1–120 minutes.');
        clean.minutes = block.minutes;
      }
      if (block.type === 'counter') {
        clean.min = number(block.min ?? 0,-1e9,1e9,'minimum'); clean.max = number(block.max ?? 100,clean.min,1e9,'maximum');
        clean.initial = number(block.initial ?? clean.min,clean.min,clean.max,'starting value'); clean.step = number(block.step ?? 1,1e-6,1e9,'step');
      }
      if (block.type === 'table') {
        if (!Array.isArray(block.columns) || !block.columns.length || block.columns.length > 8 || !Array.isArray(block.rows) || block.rows.length > 50) throw Error('Tables allow 1–8 columns and up to 50 rows.');
        clean.columns = block.columns.map(v => text(v,80,'column'));
        clean.rows = block.rows.map(row => { if (!Array.isArray(row) || row.length !== clean.columns.length) throw Error('Table rows must match the columns.'); return row.map(v => text(v,500,'cell',true)); });
      }
      if (block.type === 'form') clean.fields = fields(block);
      return clean;
    });
    const result = {schemaVersion:1, id:input.id, name:text(input.name,80,'panel name'), description:text(input.description,500,'description',true), blocks};
    // Do not add defaults to old documents: existing checked hashes stay valid.
    if (input.placement !== undefined) { if (!placements.includes(input.placement)) throw Error('Choose a supported workspace placement.'); result.placement = input.placement; }
    if(input.workspace!==undefined) {if(input.blocks.length)throw Error('Workspace designs use an empty blocks array. Create separate panels for content.');result.workspace=workspace(input.workspace);}
    return result;
  }
  function timerState(value, minutes) {
    if (value === null || value === undefined) return {minutes,deadline:null,remainingSeconds:minutes * 60};
    if (typeof value === 'number') return {minutes,deadline:value,remainingSeconds:minutes * 60};
    return value;
  }
  function data(manifest, input = {}) {
    object(input, manifest.blocks.map(block => block.id)); const result = {};
    for (const block of manifest.blocks) {
      if (!Object.hasOwn(input,block.id)) continue;
      const value = input[block.id];
      if (block.type === 'notes') result[block.id] = text(value,16000,'notes',true);
      else if (block.type === 'checklist') {
        if (!Array.isArray(value) || value.length !== block.items.length || value.some(v => typeof v !== 'boolean')) throw Error('Invalid checklist state.');
        result[block.id] = [...value];
      } else if (block.type === 'timer') {
        if (value === null || typeof value === 'number') {
          if (value !== null && (!Number.isSafeInteger(value) || value < 0 || value > Date.now()+121*60000)) throw Error('Invalid timer state.');
          result[block.id] = value;
        } else {
          object(value,['minutes','deadline','remainingSeconds']);
          if (!Number.isInteger(value.minutes) || value.minutes < 1 || value.minutes > 120 || !Number.isInteger(value.remainingSeconds) || value.remainingSeconds < 0 || value.remainingSeconds > value.minutes*60 || (value.deadline !== null && (!Number.isSafeInteger(value.deadline) || value.deadline < 0 || value.deadline > Date.now()+121*60000))) throw Error('Invalid timer state.');
          result[block.id] = {...value};
        }
      } else if (block.type === 'counter') result[block.id] = number(value,block.min,block.max,'counter value');
      else if (block.type === 'form') {
        object(value,block.fields.map(f => f.id)); const saved = {};
        for (const f of block.fields) if (Object.hasOwn(value,f.id)) {
          const v = value[f.id];
          if (f.type === 'text') saved[f.id] = text(v,2000,'form input',true);
          if (f.type === 'number') saved[f.id] = v === '' ? '' : number(v,-1e12,1e12,'form number');
          if (f.type === 'checkbox') { if (typeof v !== 'boolean') throw Error('Invalid checkbox.'); saved[f.id] = v; }
          if (f.type === 'select') { if (v !== '' && !f.options.includes(v)) throw Error('Invalid choice.'); saved[f.id] = v; }
        }
        result[block.id] = saved;
      } else throw Error('This block does not store editable data.');
    }
    return result;
  }
  // A small arithmetic parser, not executable JavaScript. Bounded input/tokens/depth.
  function calculate(expression) {
    if (typeof expression !== 'string' || expression.length > 256) throw Error('Use an expression shorter than 256 characters.');
    const source = expression.replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-').replace(/π/g,'pi');
    const tokens = []; const re = /\s*(?:(\d*\.?\d+(?:e[+-]?\d+)?)|([a-z]+)|([+\-*/%^(),]))/igy; let end = 0, match;
    while ((match = re.exec(source))) { if (match.index !== end) break; tokens.push(match[1] ? Number(match[1]) : (match[2] || match[3]).toLowerCase()); end = re.lastIndex; if (tokens.length > 128) throw Error('Expression is too complex.'); }
    if (source.slice(end).trim() || !tokens.length) throw Error('Use numbers, arithmetic, parentheses or sqrt, abs, round, min, max.');
    let pos = 0, depth = 0; const peek=()=>tokens[pos], take=()=>tokens[pos++];
    function atom() {
      if (++depth > 24) throw Error('Too many nested parentheses.');
      let value, token = take();
      if (typeof token === 'number') value=token;
      else if (token === '(') { value=sum(); if(take()!==')') throw Error('Close the parentheses.'); }
      else if (token === 'pi') value=Math.PI;
      else if (token === 'e') value=Math.E;
      else {
        const functions={sqrt:Math.sqrt,abs:Math.abs,round:Math.round,min:Math.min,max:Math.max};
        if (!Object.hasOwn(functions,token) || take()!=='(') throw Error('Check the expression.');
        const args=[sum()]; while(peek()===',') {take();args.push(sum());}
        if(take()!==')' || args.length>16 || (!['min','max'].includes(token) && args.length!==1)) throw Error('Check function arguments.');
        value=functions[token](...args);
      }
      depth--; return value;
    }
    function power() { let v=atom(); if(peek()==='^') {take();v=v**unary();} return v; }
    function unary() { if(peek()==='+' || peek()==='-') {const op=take();return (op==='-'?-1:1)*unary();}return power(); }
    function product() {let v=unary();while(['*','/','%'].includes(peek())) {const op=take(),b=unary();v=op==='*'?v*b:op==='/'?v/b:v%b;}return v;}
    function sum() {let v=product();while(['+','-'].includes(peek())) {const op=take(),b=product();v=op==='+'?v+b:v-b;}return v;}
    const value=sum(); if(pos!==tokens.length || !Number.isFinite(value)) throw Error('This expression has no finite result.');
    return Number(value.toPrecision(12));
  }
  const sample={schemaVersion:1,id:'notes-and-focus',name:'Notes & Focus',description:'A private scratchpad, a short checklist and a focus timer.',blocks:[{id:'notes',type:'notes',label:'My notes',text:''},{id:'tasks',type:'checklist',label:'Next steps',items:['Choose one task','Make progress','Review the result']},{id:'focus',type:'timer',label:'Focus timer',minutes:25}]};
  const templates = {
    focus:sample,
    calculator:{schemaVersion:1,id:'studio-calculator',name:'Studio Calculator',description:'Fast arithmetic without a model call. Type an expression or use the keypad.',placement:'left',blocks:[{id:'calculate',type:'calculator',label:'Calculator'},{id:'convert',type:'converter',label:'Unit converter'}]},
    tracker:{schemaVersion:1,id:'daily-tracker',name:'Daily Tracker',description:'A simple daily goal and a place to capture progress.',placement:'right',blocks:[{id:'goal',type:'counter',label:'Completed today',initial:0,min:0,max:10,step:1},{id:'entry',type:'form',label:'Daily check-in',fields:[{id:'topic',type:'text',label:'What did you work on?'},{id:'energy',type:'select',label:'Energy level',options:['Low','Steady','High']},{id:'reviewed',type:'checkbox',label:'Reviewed today'}]}]},
    reference:{schemaVersion:1,id:'reference-board',name:'Reference Board',description:'A compact reference table and editable notes.',placement:'right',blocks:[{id:'reference',type:'table',label:'Priority guide',columns:['Priority','Meaning'],rows:[['Now','One clear next action'],['Next','Ready after the current task'],['Later','Keep for review']]},{id:'notes',type:'notes',label:'My reference notes',text:''}]}
  };
  const api=Object.freeze({validate,data,sample,templates,types,timerState,calculate,placements,workspace,workspaceDefaults,leftSections,rightSections});
  if(typeof module!=='undefined' && module.exports) module.exports=api; else root.SeneschalExtensionSchema=api;
})(typeof window!=='undefined'?window:globalThis);
