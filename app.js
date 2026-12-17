const defaultLifts = ['Bench', 'Squat', 'Clean', 'Deadlift'];
const outcomes = ['Finished all sets', 'Failed last set', 'Failed before last set'];
const initial = {
  roster: [
    {id:1,name:'Mason Reed',rack:'1',maxes:[225,305,185,385]},
    {id:2,name:'Avery Brooks',rack:'1',maxes:[175,255,145,315]},
    {id:3,name:'Jordan Hayes',rack:'2',maxes:[205,285,165,365]},
    {id:4,name:'Cameron Cole',rack:'2',maxes:[155,205,115,265]}
  ],
  plans: Object.fromEntries(defaultLifts.map(lift => [lift, [65,75,85].map(percent => ({reps:3,percent}))])),
  history: [], tests: [], testingWeeks: {}
};
const key = 'kfb-lifting-pilot-v1';
let state = structuredClone(initial);
try { const saved = localStorage.getItem(key); if (saved) state = JSON.parse(saved); } catch {}
const liftNames = data => data.exercises?.map(exercise => exercise.name) ?? defaultLifts;
const defaultExercises = () => defaultLifts.map(name => ({name, equipment:'barbell'}));
state.exercises ??= defaultExercises();
let lifts = liftNames(state);
const activeLifts = () => lifts.filter((_,index) => !state.exercises[index].archived);
const equipmentLabel = index => state.exercises[index].equipment === 'dumbbell' ? 'lb each' : 'lb';
let view = 'home';
state.testingWeeks ??= {};
const performanceTests = [
  {key:'broadJump', label:'Broad jump (in)', step:0.25},
  {key:'fortyTime', label:'40-yard dash (sec)', step:0.01}
];
const visibilityOptions = [
  ['leaderboards','Show leaderboards'],
  ['stickerStandings','Show helmet sticker standings'],
  ['performanceCard','Show player performance cards'],
  ['liftRecords','Show tested lift records and tier targets on player cards'],
  ['performanceResults','Show performance-test results on player cards and leaderboards'],
  ['measurements','Show height and weight on player cards']
];
const defaultTeamSettings = {
  name:'Kings Knights', motto:'Win The Rep!', logo:'', primary:'#a20f23', secondary:'#cf2840',
  groups:[], barbellIncrement:5, dumbbellIncrement:5, tests:performanceTests.map(test=>test.key),
  weighIn:'required', visibility:Object.fromEntries(visibilityOptions.map(([key])=>[key,true]))
};
const teamSettings = () => state.settings ?? defaultTeamSettings;
const defaultBurpeeListName = 'Burpee List';
const burpeeNameLimit = 60;
const burpeeCounterEnabled = () => teamSettings().burpeeCounterEnabled ?? true;
const trackedTests = () => performanceTests.filter(test=>teamSettings().tests.includes(test.key));
const playerVisibility = key => teamSettings().visibility[key];
const barbellIncrements = [5,10,15,20,25];
const logoSizeLimit = 256*1024;
const logoUploadLimit = 10*1024*1024;
const logoTypes = ['image/png','image/jpeg','image/webp'];
const validColor = value => typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value);
function validDatedFlags(history) {
  return history && typeof history==='object' && !Array.isArray(history) &&
    Object.entries(history).every(([date,flag])=>validTestDate(date) && typeof flag==='boolean');
}
function validTeamSettings(settings) {
  return settings && typeof settings.name==='string' && settings.name.trim() && settings.name.length<=80 &&
    typeof settings.motto==='string' && settings.motto.length<=100 &&
    typeof settings.logo==='string' && settings.logo.length<=Math.ceil(logoSizeLimit/3)*4+32 &&
    (!settings.logo || /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(settings.logo)) &&
    validColor(settings.primary) && validColor(settings.secondary) &&
    Array.isArray(settings.groups) && settings.groups.length<=100 &&
    settings.groups.every(group=>typeof group==='string' && Boolean(group.trim()) && group.length<=40) &&
    barbellIncrements.includes(settings.barbellIncrement) && validIncrement(settings.dumbbellIncrement) &&
    Array.isArray(settings.tests) && settings.tests.every(key=>performanceTests.some(test=>test.key===key)) &&
    ['required','optional','off'].includes(settings.weighIn) &&
    (settings.burpeeCounterEnabled===undefined || typeof settings.burpeeCounterEnabled==='boolean') &&
    (settings.burpeeListName===undefined || (typeof settings.burpeeListName==='string' &&
      Boolean(settings.burpeeListName.trim()) && settings.burpeeListName.length<=burpeeNameLimit)) &&
    (settings.burpeeCounterHistory===undefined || validDatedFlags(settings.burpeeCounterHistory)) &&
    visibilityOptions.every(([key])=>typeof settings.visibility?.[key]==='boolean');
}
const bioFields = [
  {key:'height', label:'Height'},
  {key:'weight', label:'Body weight (lb)'}
];
state.performance ??= {};
state.attendance ??= [];
state.testingWeights ??= {};
const testingDates = () => [...new Set([...Object.keys(state.testingWeeks), ...Object.keys(state.performance)])].sort();
const rosterTestingDates = () => [...new Set([...testingDates(),...Object.keys(state.testingWeights)])].sort();
const performanceResult = (date,id,key) => state.performance[date]?.[id]?.[key] ?? null;
let testDate = rosterTestingDates().at(-1) ?? '';
let baselineDate = null, comparisonDate = '';
const screen = document.querySelector('#screen');
const notice = document.querySelector('#notice');
const safe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function save(message = '') {
  try { localStorage.setItem(key,JSON.stringify(state)); notice.textContent = message; return true; }
  catch { notice.textContent = 'Browser storage is unavailable or full. Export a backup before closing.'; return false; }
}
function prescribe(max, percent, reps, exercise) {
  if (!max) return {reps,percent,weight:null,message:'Enter a working max'};
  if (exercise?.equipment === 'dumbbell') {
    const step = exercise.increment;
    const weight = Math.round((max * percent / 100) / step) * step;
    return {reps,percent,weight:weight || null,dumbbell:true,message:weight ? '' : 'Verify dumbbell weight with coach'};
  }
  const step = teamSettings().barbellIncrement;
  const target = percent / 100 * Math.round(max);
  const weight = step===5 ? Math.round(target/5)*5 : Math.max(45,45+Math.round((target-45)/step)*step);
  const entry = plateTable[weight];
  return {reps,percent,weight,plates:entry === '0' ? 'Empty bar' : entry?.split('-').join(' + '),message:entry ? '' : 'Verify load and plates with coach'};
}
function activeRoster() {
  return state.roster.filter(player => !player.archived);
}
function setTiles(sets, label = 'Set', dose) {
  return sets.map((s,i) => `<div class="set"><small>${label} ${i+1} · ${s.percent}%</small><strong>${s.weight === null ? '—' : (dose??s.reps)+' × '+s.weight+(s.dumbbell?' lb each':' lb')}</strong><small>${s.message || (s.dumbbell?'Dumbbell weight':'Per side: '+s.plates)}</small></div>`).join('');
}
function validTestDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === date;
}
function shortDate(date) {
  const [year,month,day] = date.split('-');
  return `${month}/${day}/${year.slice(-2)}`;
}
function testedMax(date, playerId, liftIndex) {
  return state.testingWeeks[date]?.[playerId]?.[liftIndex] ?? null;
}
function dateOptions(dates, selected) {
  return dates.map(date => `<option value="${date}" ${date===selected?'selected':''}>${shortDate(date)}</option>`).join('');
}
const comparisonMetricOverrides = new WeakMap();
function comparisonLiftIncluded(exercise) {
  return comparisonMetricOverrides.get(exercise) ??
    (exercise.equipment!=='dumbbell' && !/\bsplit[\s-]*squats?\b/i.test(exercise.name));
}
const comparisonTestIncluded = test => comparisonMetricOverrides.get(test) ?? true;
function testingComparison() {
  const dates = testingDates();
  if (!dates.length) return '<section><p>Enter testing results in Off-Season Roster to start a comparison.</p></section>';
  if (!dates.includes(comparisonDate)) comparisonDate = dates.at(-1);
  if (baselineDate !== '' && !dates.includes(baselineDate)) baselineDate = dates.at(-2) ?? '';
  return `<section><fieldset class="line comparison-lifts"><legend>Lifts and tests to include</legend>
    ${state.exercises.map((exercise,index)=>`<label><input type="checkbox" data-comparison-lift="${index}" ${comparisonLiftIncluded(exercise)?'checked':''}>
      ${safe(exercise.name)}${exercise.archived?' (archived)':''}</label>`).join('')}
    ${trackedTests().map(test=>`<label><input type="checkbox" data-comparison-test="${performanceTests.indexOf(test)}" ${comparisonTestIncluded(test)?'checked':''}>
      ${safe(test.label)}</label>`).join('')}
    </fieldset><div class="line"><label>Baseline date<select id="test-baseline"><option value="">Select a date</option>${dateOptions(dates,baselineDate)}</select></label>
    <label>Comparison date<select id="test-comparison">${dateOptions(dates,comparisonDate)}</select></label></div>
    <div id="test-comparison-table">${comparisonTable()}</div></section>`;
}
function comparisonTable() {
  const columns = [
    ...state.exercises.flatMap((exercise,index)=>comparisonLiftIncluded(exercise)
      ? [{label:`${exercise.name} (${equipmentLabel(index)})`, read:(date,id)=>testedMax(date,id,index)}] : []),
    ...trackedTests().filter(comparisonTestIncluded).map(({label,key})=>({label,lowerIsBetter:key==='fortyTime',read:(date,id)=>performanceResult(date,id,key)}))
  ];
  if (!columns.length) return '<p>Select a lift or test to include in the comparison.</p>';
  const players = reportPlayers();
  if (!players.length && reportPosition) return '<p>No players match this position group.</p>';
  const rows = players.map(player => `<tr><th scope="row">${strengthBadge(player)}</th>${columns.map(({read,lowerIsBetter},index) => {
    const before = read(baselineDate,player.id);
    const after = read(comparisonDate,player.id);
    const delta = before === null || after === null ? null : Number((after-before).toFixed(8));
    const group = index % 2 ? 'metric-alt' : '';
    const direction = delta ? ((lowerIsBetter ? delta < 0 : delta > 0) ? 'improved' : 'declined') : '';
    return baselineDate
      ? `<td class="metric-start ${group}">${before??'—'}</td><td class="${group}">${after??'—'}</td><td class="${group} metric-change ${direction}">${delta===null?'—':(delta>0?'+':'')+delta}</td>`
      : `<td class="metric-start ${group}">${after??'—'}</td>`;
  }).join('')}</tr>`).join('');
  return `<div class="table test-table comparison-table report-scroll" tabindex="0" role="region" aria-label="Testing week comparison results"><table><thead><tr><th scope="col" class="report-player" ${baselineDate?'rowspan="2"':''}>Player</th>${columns.map(({label},index) => `<th class="metric-start ${index % 2 ? 'metric-alt' : ''}" scope="${baselineDate?'colgroup':'col'}" colspan="${baselineDate?3:1}">${safe(label)}</th>`).join('')}</tr>
    ${baselineDate ? `<tr>${columns.map((_,index) => `<th class="metric-start ${index % 2 ? 'metric-alt' : ''}" scope="col">${shortDate(baselineDate)}</th><th class="${index % 2 ? 'metric-alt' : ''}" scope="col">${shortDate(comparisonDate)}</th><th class="${index % 2 ? 'metric-alt' : ''}" scope="col">Change</th>`).join('')}</tr>` : ''}</thead><tbody>${rows}</tbody></table></div>`;
}
let rosterSort = {key:'',descending:false};
const rosterCollator = new Intl.Collator('en',{numeric:true,sensitivity:'base'});
function lastName(name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length>1 && /^(?:jr\.?|sr\.?|ii|iii|iv|v)$/i.test(parts.at(-1))) parts.pop();
  return parts.at(-1);
}
function rosterSortValue(player,key) {
  if (key==='last-name') return lastName(player.name);
  if (key==='rack') return player.rack;
  if (key==='test-weight') return state.testingWeights[testDate]?.[player.id];
  if (key.startsWith('tested:')) return testedMax(testDate,player.id,lifts.indexOf(key.slice(7)));
  if (key.startsWith('working:')) return player.maxes[lifts.indexOf(key.slice(8))];
  if (performanceTests.some(test=>test.key===key)) return performanceResult(testDate,player.id,key);
  return player[key];
}
function sortedRoster() {
  const players = activeRoster();
  const {key,descending} = rosterSort;
  if (!key) return players;
  return players.sort((a,b)=>{
    const left = rosterSortValue(a,key);
    const right = rosterSortValue(b,key);
    if (left==null || right==null) return Number(left==null)-Number(right==null);
    const order = typeof left==='number' ? left-right : rosterCollator.compare(left,right);
    return (descending?-order:order) || rosterCollator.compare(a.name,b.name) || a.id-b.id;
  });
}
function rosterSortButton(key,label,context=label) {
  const active = rosterSort.key===key;
  const arrow = active ? (rosterSort.descending?'↓':'↑') : '↕';
  return `<button type="button" class="roster-sort" data-roster-sort="${safe(key)}" aria-pressed="${active}" aria-label="Sort by ${safe(context)}${active?(rosterSort.descending?', descending':', ascending'):''}">${safe(label)} <span aria-hidden="true">${arrow}</span></button>`;
}
function sortRoster(key) {
  rosterSort = {key,descending:rosterSort.key===key ? !rosterSort.descending : !['last-name','rack'].includes(key)};
  const table = document.querySelector('.roster-scroll');
  const body = table.querySelector('tbody');
  const rows = new Map([...body.rows].map(row=>[Number(row.dataset.rosterPlayer),row]));
  const left = table.scrollLeft;
  for (const player of sortedRoster()) body.append(rows.get(player.id));
  for (const control of table.querySelectorAll('[data-roster-sort]')) {
    const active = control.dataset.rosterSort===key;
    control.setAttribute('aria-pressed',String(active));
    const label = control.getAttribute('aria-label').replace(/, (?:ascending|descending)$/,'');
    control.setAttribute('aria-label',label+(active?(rosterSort.descending?', descending':', ascending'):''));
    control.querySelector('span').textContent = active ? (rosterSort.descending?'↓':'↑') : '↕';
  }
  table.scrollLeft = left;
  table.scrollTop = 0;
}
const dumbbellEstimateRules = [
  {id:'split-squat', title:'split-squat', source:'Squat', sourceIndex:1, percent:25,
    matches:name=>/\bsplit[\s-]*squats?\b/i.test(name)},
  {id:'flat-bench', title:'flat dumbbell bench', source:'Bench', sourceIndex:0, percent:40,
    matches:name=>/\bbench\b/i.test(name) && !/\b(?:incline[d]?|decline[d]?)\b/i.test(name)},
  {id:'incline-bench', title:'incline dumbbell bench', source:'Bench', sourceIndex:0, percent:32.5,
    matches:name=>/\bincline[d]?\b/i.test(name) && /\b(?:bench|press)\b/i.test(name) && !/\bshoulder\b/i.test(name)}
];
function dumbbellEstimates(rule,replaceExisting) {
  const sourceIndex = strengthLiftIndices()[rule.sourceIndex];
  const targetIndex = state.exercises.findIndex(exercise=>
    !exercise.archived && exercise.equipment==='dumbbell' && rule.matches(exercise.name));
  if (sourceIndex<0 || targetIndex<0) return null;
  const step = state.exercises[targetIndex].increment;
  const testDates = Object.keys(state.testingWeeks).sort().reverse();
  const rows = [];
  let missing = 0;
  let kept = 0;
  for (const player of activeRoster()) {
    const working = player.maxes[sourceIndex];
    const testedDate = working>0 ? undefined : testDates.find(date=>testedMax(date,player.id,sourceIndex)>0);
    const base = testedDate ? testedMax(testedDate,player.id,sourceIndex) : working;
    if (!Number.isFinite(base) || base<=0) { missing++; continue; }
    const current = player.maxes[targetIndex];
    if (!replaceExisting && current!=null) { kept++; continue; }
    const estimate = Math.floor(base*rule.percent/(100*step))*step;
    if (estimate>0 && estimate!==current) rows.push({player,base,testedDate,current,estimate});
  }
  return {targetIndex,rows,missing,kept};
}
function dumbbellEstimatePreview(rule,estimates) {
  const {rows,missing,kept} = estimates;
  return `<p>${rows.length} ready to update · ${missing} missing a ${rule.source.toLowerCase()} max${kept ? ` · ${kept} existing values kept` : ''}</p>
    ${rows.length ? `<div class="table"><table><thead><tr><th scope="col">Player</th><th scope="col">${rule.source} (lb)</th><th scope="col">Current (lb each)</th><th scope="col">Estimate (lb each)</th></tr></thead>
      <tbody>${rows.map(({player,base,testedDate,current,estimate})=>`<tr><th scope="row">${safe(player.name)}</th>
        <td>${base} <small>${testedDate?'Tested '+shortDate(testedDate):'Working max'}</small></td><td>${current??'—'}</td><td>${estimate}</td>
      </tr>`).join('')}</tbody></table></div>` : ''}`;
}
function dumbbellEstimatePanel(rule) {
  const estimates = dumbbellEstimates(rule,false);
  return `<section><details id="${rule.id}-estimates"><summary>Fill ${rule.title} working maxes</summary>
    ${estimates ? `<p class="muted">Each dumbbell is estimated at ${rule.percent}% of the ${rule.source.toLowerCase()} working max, or the latest saved test if there is no working max. Estimates round down to the available increment.</p>
      <form data-dumbbell-estimates="${rule.id}">
        <label class="dumbbell-estimate-replace"><input type="checkbox" name="replaceExisting"> Replace existing ${rule.title} working maxes</label>
        <div data-estimate-preview>${dumbbellEstimatePreview(rule,estimates)}</div>
        <button class="primary" ${estimates.rows.length?'':'disabled'}>Apply estimates</button>
      </form>` : `<p>Add an active ${rule.source.toLowerCase()} and ${rule.title} lift under Lifts to calculate estimates.</p>`}
  </details></section>`;
}
const heightFractions = ['0','1/8','1/4','3/8','1/2','5/8','3/4','7/8'];
function heightPicker(player) {
  const totalEighths = Math.round((player?.height ?? 0)*8);
  const feet = Math.min(10,Math.floor(totalEighths/96));
  const inches = Math.floor((totalEighths-feet*96)/8);
  const option = (value,label,selected)=>`<option value="${value}" ${value===selected?'selected':''}>${label}</option>`;
  return `<div class="height-picker" data-height-picker="${player?.id??''}" role="group" aria-label="Height${player?' for '+safe(player.name):''}">
    <label>Feet<select name="heightFeet"><option value="">—</option>${Array.from({length:10},(_,i)=>option(i+1,i+1,feet)).join('')}</select></label>
    <label>Inches<select name="heightInches">${Array.from({length:13},(_,i)=>option(i,i,inches)).join('')}</select></label>
    <label>Fraction<select name="heightEighths">${heightFractions.map((label,i)=>option(i,label,totalEighths%8)).join('')}</select></label>
  </div>`;
}
function readHeight(picker) {
  const feet = picker.querySelector('[name="heightFeet"]').value;
  if (!feet) return null;
  const inches = picker.querySelector('[name="heightInches"]').value;
  const eighths = picker.querySelector('[name="heightEighths"]').value;
  return Number(feet)*12 + Number(inches) + Number(eighths)/8;
}
const helmetStickerMessageLimit = 500;
const validHelmetStickerMessage = message=>typeof message==='string' && Boolean(message.trim()) && message.length<=helmetStickerMessageLimit;
function manageHelmetStickers(player) {
  const list = document.querySelector('#sticker-manage-list');
  list.innerHTML = player.helmetStickers?.length ? `<ul class="sticker-manage-list">${player.helmetStickers.map((sticker,index)=>`<li>
    <p class="sticker-message">${safe(sticker.message)}</p><small>${shortDate(sticker.date)}</small>
    <details><summary aria-label="Delete helmet sticker ${index+1}">Delete</summary>
      <p>Remove this sticker and its message from the player’s card?</p>
      <button type="button" class="remove-player" data-delete-sticker="${index}">Confirm delete</button>
    </details>
  </li>`).join('')}</ul>` : '<p>No stickers awarded yet.</p>';
}
let editingRoster = false;
function rosterEditor() {
  const archived = state.roster.filter(player => player.archived);
  return `<section class="roster-editor">
    <button type="button" id="toggle-roster-edit" class="primary">Done</button>
    <p class="muted">Save each name you change. Archived players can be restored or permanently deleted below.</p>
    ${sortedRoster().map(player=>`<form class="line roster-edit-row" data-roster-rename="${player.id}">
      <input name="playerName" value="${safe(player.name)}" aria-label="Name of ${safe(player.name)}" autocomplete="off" required>
      <button type="submit">Save name</button>
      <button type="button" class="remove-player" data-remove-player="${player.id}">Archive</button>
    </form>`).join('') || '<p>No active players on the roster.</p>'}
  </section>
  ${archived.length ? `<section><details><summary>Archived players (${archived.length})</summary>
    ${archived.map(p => `<div class="line review-row"><span>${strengthBadge(p)}</span><button type="button" data-restore-player="${p.id}" aria-label="Restore ${safe(p.name)} to roster">Restore</button><button type="button" class="remove-player" data-delete-player="${p.id}" aria-label="Permanently delete ${safe(p.name)}">Delete permanently</button></div>`).join('')}
  </details></section>` : ''}`;
}
function roster() {
  const heading = '<h1>Off-Season Roster</h1>';
  if (editingRoster) {
    screen.innerHTML = heading + rosterEditor();
    return;
  }
  const dates = rosterTestingDates();
  const testedLabel = testDate ? `Tested max ${shortDate(testDate)}` : 'Tested max';
  const tests = trackedTests();
  screen.innerHTML = `${heading}<p class="muted">Choose the test date to enter results. Working maxes drive workout loads.</p>
  <datalist id="roster-group-options">${teamSettings().groups.map(group=>`<option value="${safe(group)}"></option>`).join('')}</datalist>
  <section><h2>Add a player</h2>
  <form id="add-player">
    <label>Player name<input id="new-player-name" name="playerName" required></label>
    <div id="new-player-details" hidden>
      <div class="line player-fields">
        ${heightPicker()}
        <label>Body weight (lb)<input name="weight" type="number" min="0.1" max="1500" step="0.1"></label>
        <label>Group<input name="rack" size="6" list="roster-group-options" placeholder="Optional"></label>
        ${activeLifts().map(l=>{const index=lifts.indexOf(l);return `<label>${safe(l)} working max (${equipmentLabel(index)})<input name="max${index}" type="number" min="1" max="1500" step="any" inputmode="decimal"></label>`;}).join('')}
      </div>
      <p class="muted">You can leave any working max blank and fill it in later.</p>
      <button class="primary">Add player</button>
    </div>
  </form></section>
  ${dumbbellEstimateRules.map(dumbbellEstimatePanel).join('')}
  <section><div class="line"><label>Testing date<input id="testing-date" type="date" value="${safe(testDate)}"></label>
  <label>Saved testing dates<select id="saved-testing-date"><option value="">Choose a date</option>${dateOptions(dates,testDate)}</select></label>
    <div class="line roster-testing-actions">
      <button type="button" id="delete-testing-day" class="remove-player" ${dates.includes(testDate)?'':'disabled'}>Delete testing day</button>
      <button type="button" id="toggle-roster-edit" class="primary">Edit Roster</button>
    </div></div>
    <div id="testing-delete-confirmation" class="daily-player-item" hidden>
      <p>Delete tested maxes, test-day weights, broad jumps, and 40 times for <strong>${testDate?shortDate(testDate):''}</strong>? This cannot be undone.</p>
      <div class="line"><button type="button" id="confirm-testing-delete" class="primary">Confirm delete</button>
        <button type="button" id="cancel-testing-delete">Cancel</button></div>
    </div>
  <div class="table test-table roster-scroll" tabindex="0" role="region" aria-label="Player roster and maxes"><table><thead><tr>
    <th scope="col"><div class="roster-name-heading">
      <small class="roster-sticker-hint">Award Helmet Stickers</small>
      ${rosterSortButton('last-name','Last name')}</div></th><th scope="col">${rosterSortButton('rack','Group')}</th>
    ${[...bioFields,...tests].map(({key,label})=>`<th scope="col">${rosterSortButton(key,label)}</th>`).join('')}
    <th scope="col">${rosterSortButton('test-weight','Test-day weight (lb)')}</th>
    ${activeLifts().map(l=>`<th scope="col">${safe(l)} (${equipmentLabel(lifts.indexOf(l))})
      <div class="line roster-lift-sorts">${rosterSortButton('tested:'+l,'Tested',l+' tested max')}${rosterSortButton('working:'+l,'Working',l+' working max')}</div></th>`).join('')}
  </tr></thead><tbody>
  ${sortedRoster().map(p=>`<tr data-roster-player="${p.id}"><th scope="row">
    <div class="roster-player-actions">
      <button type="button" class="award-sticker helmet-sticker" data-award-sticker="${p.id}" aria-haspopup="dialog" aria-label="Award Helmet Sticker to ${safe(p.name)}" title="Award Helmet Sticker"><span aria-hidden="true">★</span></button>
      <span data-roster-tier="${p.id}">${strengthBadge(p)}</span>
    </div>
    </th><td><input aria-label="Group for ${safe(p.name)}" size="4" list="roster-group-options" data-player="${p.id}" data-rack value="${safe(p.rack)}"></td>
  <td>${heightPicker(p)}</td>
  <td><input aria-label="Body weight (lb) for ${safe(p.name)}" type="number" min="0.1" max="1500" step="0.1" data-bio="weight" data-athlete-id="${p.id}" value="${p.weight??''}"></td>
  ${tests.map(({key,label,step})=>`<td><input aria-label="${label} for ${safe(p.name)}" type="number" min="${step}" max="1500" step="${step}" data-performance="${key}" data-athlete-id="${p.id}" value="${performanceResult(testDate,p.id,key)??''}" ${testDate?'':'disabled'}></td>`).join('')}
  <td><input aria-label="Test-day weight for ${safe(p.name)}" type="number" min="0.1" max="1500" step="0.1" data-testing-weight="${p.id}" value="${state.testingWeights[testDate]?.[p.id]??''}" ${testDate?'':'disabled'}></td>
  ${p.maxes.map((m,i)=>state.exercises[i].archived?'':`<td><div class="max-pair">
  <label>${testedLabel}<input aria-label="${safe(lifts[i])} ${testedLabel} for ${safe(p.name)}" type="number" min="1" max="1500" step="any" data-tested-player="${p.id}" data-tested-lift="${i}" value="${testedMax(testDate,p.id,i)??''}" ${testDate?'':'disabled'}></label>
  <label>Working max<input aria-label="${safe(lifts[i])} working max for ${safe(p.name)}" type="number" min="1" max="1500" step="any" data-player="${p.id}" data-max="${i}" value="${m??''}"></label>
  </div></td>`).join('')}</tr>`).join('')}</tbody></table></div></section>
  <section><details><summary>Bulk import players</summary><form id="import"><label>Paste player names or rows from Sheets<textarea required rows="4" placeholder="One player name per line"></textarea></label><p class="muted">Names alone are enough. To include groups or working maxes, paste tab-separated columns in this order: Name, Group, ${lifts.map(safe).join(", ")}.</p><button class="primary">Add players</button></form></details></section>
  <dialog id="award-sticker-dialog" class="sticker-dialog" aria-labelledby="award-sticker-heading">
    <h2 id="award-sticker-heading">Award Helmet Sticker</h2>
    <p id="award-sticker-player"></p>
    <form id="award-sticker-form">
      <input type="hidden" name="playerId">
      <label>Message to player<textarea name="message" rows="4" maxlength="${helmetStickerMessageLimit}" required autofocus placeholder="Perfect attendance, great hustle…"></textarea></label>
      <p class="muted" id="award-sticker-error" role="status" hidden>Enter a message for the player.</p>
      <div class="line"><button type="submit" class="primary">Award sticker</button><button type="button" data-close-sticker-dialog>Cancel</button></div>
    </form>
    <div class="sticker-management">
      <h3 id="sticker-manage-heading" tabindex="-1">Awarded stickers</h3>
      <p id="sticker-manage-status" class="muted" role="status"></p>
      <div id="sticker-manage-list"></div>
    </div>
  </dialog>`;
}
const masterPositionFields = [
  {key:'offensivePosition',label:'Offensive position',options:['QB','RB','OL','WR']},
  {key:'defensivePosition',label:'Defensive position',options:['DL','LB','DB','K']}
];
const masterFields = [
  {key:'name',label:'Name',type:'text'},
  {key:'birthday',label:'Birthday',type:'date'},
  {key:'graduationYear',label:'Graduation year',type:'text',inputmode:'numeric'},
  {key:'jerseyNumber',label:'Jersey number',type:'text',inputmode:'numeric'},
  {key:'parentName',label:'Parent name',type:'text'},
  {key:'parentEmail',label:'Parent email',type:'email'},
  {key:'parentPhone',label:'Parent phone number',type:'tel'},
  {key:'playerEmail',label:'Player email',type:'email'},
  {key:'playerPhone',label:'Player phone number',type:'tel'},
  ...masterPositionFields
];
const masterDisplayFields = [masterFields[0],...masterPositionFields,...masterFields.slice(1,-masterPositionFields.length)];
function masterRosterField({key,label,type,inputmode,options}, value = '') {
  if (options) {
    const savedOption = value && !options.includes(value)
      ? `<option value="${safe(value)}" selected>${safe(value)} (saved)</option>` : '';
    return `<label>${label}<select name="${key}">
      <option value="" ${value ? '' : 'selected'}>Unassigned</option>
      ${options.map(option=>`<option value="${option}" ${value===option?'selected':''}>${option}</option>`).join('')}
      ${savedOption}</select></label>`;
  }
  return `<label>${label}<input name="${key}" type="${type}" value="${safe(value)}"
    ${inputmode?`inputmode="${inputmode}"`:''} ${key==='name'?'required':''}></label>`;
}
let masterEditId = null;
let masterPositionSort = {key:'',descending:false};
function compareMasterNames(a,b) {
  return rosterCollator.compare(lastName(a.name),lastName(b.name)) ||
    rosterCollator.compare(a.name,b.name) || a.id-b.id;
}
function masterRosterHead() {
  return `<tr>${masterDisplayFields.map(field=>{
    if (!masterPositionFields.includes(field)) return `<th scope="col">${field.label}</th>`;
    const active = masterPositionSort.key===field.key;
    const direction = masterPositionSort.descending ? 'descending' : 'ascending';
    return `<th scope="col"${active?` aria-sort="${direction}"`:''}><button type="button" class="roster-sort"
      data-master-sort="${field.key}" aria-pressed="${active}">${field.label}
      <span aria-hidden="true">${active ? (masterPositionSort.descending?'↓':'↑') : '↕'}</span></button></th>`;
  }).join('')}</tr>`;
}
function masterRosterRows(players) {
  const {key,descending} = masterPositionSort;
  return players.sort((a,b)=>{
    const left = a[key]?.trim() || '';
    const right = b[key]?.trim() || '';
    if (Boolean(left)!==Boolean(right)) return Number(!left)-Number(!right);
    return (descending?-1:1)*rosterCollator.compare(left,right) || compareMasterNames(a,b);
  }).map(player=>`<tr><th scope="row"><button type="button" data-master-edit="${player.id}" aria-label="Edit ${safe(player.name)}">${safe(player.name)}</button></th>
    ${masterDisplayFields.slice(1).map(({key})=>`<td>${safe(player[key] || '—')}</td>`).join('')}</tr>`).join('');
}
function masterRoster() {
  if (!state.masterRoster) {
    state.masterRoster = activeRoster().map(({id,name})=>({id,name}));
    save();
  }
  const players = [...state.masterRoster].sort(compareMasterNames);
  const active = players.filter(player=>!player.archived);
  const archived = players.filter(player=>player.archived);
  const editing = players.find(player=>player.id===masterEditId);
  screen.innerHTML = `<h1>Master Roster</h1>
    <section><div class="line"><button type="button" class="primary" data-master-edit="0">Add player manually</button></div>
    ${masterEditId!==null ? `<form id="master-player-form" data-player-id="${editing?.id??0}">
      <h2>${editing?`Edit ${safe(editing.name)}`:'Add player manually'}</h2><div class="settings-fields">
      ${masterDisplayFields.map(field=>masterRosterField(field,editing?.[field.key])).join('')}
      </div><div class="line settings-options"><button class="primary">Save player</button>
      <button type="button" id="cancel-master-edit">Cancel</button>
      ${editing ? `<button type="button" class="remove-player" data-master-archive="${editing.id}">Archive player</button>` : ''}</div>
    </form>` : ''}
    ${active.length ? `<p class="muted">Tap a player’s name to enter or edit their details.</p>
    <div class="table test-table roster-scroll master-roster-scroll" tabindex="0" role="region" aria-label="Master Roster">
      <table><thead>${masterRosterHead()}</thead><tbody>${masterRosterRows(active)}</tbody></table>
    </div>` : '<p>No active players in the Master Roster.</p>'}</section>
    <section><details id="master-import-panel"><summary>Bulk import players</summary>
      <form id="master-import"><p>Paste rows from Sheets or Excel, or upload a CSV. Names alone work too. Include column headers or use this order:</p>
        <p>${masterFields.map(field=>field.label).join(', ')}</p>
        <label>Paste roster rows<textarea name="rows" rows="5"></textarea></label>
        <label>Or upload a CSV<input name="csv" type="file" accept=".csv,text/csv"></label>
        <p class="muted">Matching names update existing players. Blank cells keep existing values. Use YYYY-MM-DD or M/D/YYYY for birthdays.</p>
        <button class="primary">Import players</button>
      </form></details></section>
    ${archived.length ? `<section><details><summary>Archived players (${archived.length})</summary>
      ${archived.map(player=>`<div class="line review-row"><strong>${safe(player.name)}</strong>
        <button type="button" data-master-restore="${player.id}">Restore</button>
        <button type="button" class="remove-player" data-master-delete="${player.id}">Delete permanently</button>
      </div>`).join('')}</details></section>` : ''}`;
}
function validMasterPlayer(player) {
  return player && Number.isSafeInteger(player.id) && player.id>0 && typeof player.name==='string' && Boolean(player.name.trim()) &&
    masterFields.every(({key,type})=>{
      const value = player[key];
      if (value===undefined || value==='') return key!=='name';
      if (typeof value!=='string' || value.length>254) return false;
      if (type==='date') return validTestDate(value);
      if (type==='email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
      if (key==='graduationYear') return /^\d{4}$/.test(value);
      if (key==='jerseyNumber') return /^\d{1,3}$/.test(value);
      return true;
    }) && (player.archived===undefined || typeof player.archived==='boolean');
}
function parseMasterRows(text) {
  const input = text.replace(/^\uFEFF/,'');
  const firstRow = input.split(/\r?\n/).find(row=>row.trim()) ?? '';
  const delimiter = firstRow.includes('\t') ? '\t' : ',';
  const rows = [];
  let row = [], value = '', quoted = false;
  for (let index=0;index<input.length;index++) {
    const ch = input[index];
    if (ch==='"' && quoted && input[index+1]==='"') {
      value += '"';
      index++;
    } else if (ch==='"' && (quoted || value==='')) {
      quoted = !quoted;
    } else if (!quoted && (ch===delimiter || ch==='\n' || ch==='\r')) {
      row.push(value.trim());
      value = '';
      if (ch!==delimiter) {
        rows.push(row);
        row = [];
        if (ch==='\r' && input[index+1]==='\n') index++;
      }
    } else {
      value += ch;
    }
  }
  if (quoted) throw Error('A quoted field is missing its closing quote.');
  rows.push([...row,value.trim()]);
  return rows.filter(row=>row.some(Boolean));
}
function masterImportEntries(text,existing) {
  const rows = parseMasterRows(text);
  if (!rows.length) throw Error('Paste roster rows or choose a CSV file.');
  const normalize = value => value.toLocaleLowerCase().trim().replace(/\s+/g,' ');
  const headerKey = value=>normalize(value).replace(/[^a-z0-9]/g,'');
  const fieldsByHeader = new Map(masterFields.map(({key,label})=>[headerKey(label),key]));
  for (const [label,key] of Object.entries({playername:'name',dateofbirth:'birthday',dob:'birthday',gradyear:'graduationYear',number:'jerseyNumber',
    parentsname:'parentName',parentphone:'parentPhone',playerphone:'playerPhone',offense:'offensivePosition',
    defense:'defensivePosition',offposition:'offensivePosition',defposition:'defensivePosition'})) fieldsByHeader.set(label,key);
  const identified = rows[0].map(value=>fieldsByHeader.get(headerKey(value)));
  const hasHeader = identified.includes('name');
  const keys = hasHeader ? identified : masterFields.map(field=>field.key);
  if (hasHeader) {
    if (new Set(keys.filter(Boolean)).size!==keys.filter(Boolean).length) throw Error('Use each roster column header only once.');
    rows.shift();
  }
  if (!rows.length) throw Error('The import has no player rows.');
  const roster = [...existing];
  const names = new Set();
  let nextId = Math.max(0,...existing.map(player=>player.id))+1;
  let added = 0;
  for (const [index,row] of rows.entries()) {
    const line = index+(hasHeader?2:1);
    if (!hasHeader && row.length>keys.length) throw Error(`Row ${line} has more columns than the Master Roster.`);
    const values = Object.fromEntries(keys.flatMap((key,i)=>key && row[i] ? [[key,row[i]]] : []));
    const nameKey = normalize(values.name ?? '');
    if (!nameKey) throw Error(`Enter a player name on row ${line}.`);
    if (names.has(nameKey)) throw Error(`Row ${line} repeats a player name from this import. Edit players with matching names individually.`);
    names.add(nameKey);
    const matches = existing.filter(player=>normalize(player.name)===nameKey);
    if (matches.length>1) throw Error(`Row ${line} matches multiple players. Edit that player individually.`);
    const previous = matches[0];
    const birthday = values.birthday?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (birthday) values.birthday = `${birthday[3]}-${birthday[1].padStart(2,'0')}-${birthday[2].padStart(2,'0')}`;
    const player = {...previous,...values,id:previous?.id??nextId};
    if (!validMasterPlayer(player)) throw Error(`Check the birthday, graduation year, jersey number, email addresses, or field lengths on row ${line}.`);
    if (previous) roster[roster.indexOf(previous)] = player;
    else {
      roster.push(player);
      nextId++;
      added++;
    }
  }
  return {roster,added,updated:rows.length-added};
}
async function importMasterRoster(form) {
  const fields = new FormData(form);
  const file = fields.get('csv');
  const previous = state.masterRoster;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const text = file?.size ? await file.text() : fields.get('rows');
    if (!form.isConnected || !coachUnlocked || view!=='masterRoster' || state.masterRoster!==previous) return;
    const {roster,added,updated} = masterImportEntries(text,previous);
    state.masterRoster = roster;
    save(`Master Roster import complete. Added ${added}, updated ${updated}.`);
    render();
  } catch (error) {
    notice.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
function rosterPlayerForResult(result) {
  if (result.playerId != null) return state.roster.find(p => p.id === result.playerId);
  const matches = state.roster.filter(p => p.name === result.name && p.rack === result.rack);
  return matches.length === 1 ? matches[0] : undefined;
}
function setWorkingMax(player,index,value) {
  const previous = player.maxes[index] ?? null;
  if (value===previous) return false;
  state.tests.push({playerId:player.id,name:player.name,lift:lifts[index],from:previous,to:value,date:new Date().toISOString()});
  player.maxes[index] = value;
  return true;
}
function workingMaxEditor(player, liftIndex) {
  return `<form class="line max-review" data-review-player="${player.id}" data-review-lift="${liftIndex}">
    <label>Working max (${equipmentLabel(liftIndex)})<input aria-label="${safe(lifts[liftIndex])} working max for ${safe(player.name)}" type="number" min="1" max="1500" step="any" required value="${player.maxes[liftIndex] ?? ''}"></label>
    <button type="submit">Save max</button>
  </form>`;
}
function resultSets(result) {
  return result.sets.map(s=>s.weight===null?'—':s.reps+' × '+s.weight+(s.dumbbell?' lb each':' lb')).join(' / ');
}
function resultRow(result, sessionLift, deletedLift) {
  const liftIndex = deletedLift ? -1 : lifts.indexOf(sessionLift);
  const player = result.result === outcomes[0] && liftIndex >= 0 ? rosterPlayerForResult(result) : undefined;
  const maxEditor = player && !player.archived && !state.exercises[liftIndex].archived ? workingMaxEditor(player,liftIndex) : '';
  return `<div class="line review-row"><p>${recordBadge(result)} · ${resultFeedback(result.result)}<br><small>${resultSets(result)}</small></p>${maxEditor}</div>`;
}
function settings() {
  const team = teamSettings();
  const option = (value,label,selected)=>`<option value="${value}" ${value===selected?'selected':''}>${label}</option>`;
  screen.innerHTML = `<div class="line settings-heading"><h1>Settings</h1><button type="button" data-view="backup">Backup</button></div>
  <form id="team-settings">
    <section><h2>Team Identity</h2><div class="settings-fields">
      <label>Team name<input name="name" value="${safe(team.name)}" maxlength="80" required></label>
      <label>Motto<input name="motto" value="${safe(team.motto)}" maxlength="100"></label>
      <label>Primary color<input name="primary" type="color" value="${safe(team.primary)}"></label>
      <label>Secondary color<input name="secondary" type="color" value="${safe(team.secondary)}"></label>
      <div class="team-logo-settings">
        <label>Team logo<input id="team-logo-upload" type="file" accept="image/png,image/jpeg,image/webp"><small>PNG, JPEG, or WebP up to 10 MB. The logo saves when you choose a file.</small></label>
        <div id="team-logo-preview" class="line" ${team.logo?'':'hidden'}>${teamLogo()}
          <button type="button" id="remove-team-logo">Remove logo</button></div>
        <p id="team-logo-status" class="muted" role="status">${team.logo?'Logo saved.':'No logo saved yet.'}</p>
      </div>
    </div></section>
    <section><h2>Weight Room Setup</h2><div class="settings-fields">
      <label>Rack or group names<textarea name="groups" rows="4" placeholder="One group per line">${safe((state.settings ? team.groups : [...new Set(activeRoster().map(player=>player.rack).filter(group=>group!=='Unassigned'))]).join('\n'))}</textarea><small>Suggested group names in the roster. One per line.</small></label>
      <label>Barbell load increment (lb)<select name="barbellIncrement">${barbellIncrements.map(step=>option(step,step,team.barbellIncrement)).join('')}</select></label>
      <label>Default dumbbell increment (lb)<input name="dumbbellIncrement" type="number" min="0.25" max="100" step="0.25" value="${team.dumbbellIncrement}" required><small>Used when adding new dumbbell lifts.</small></label>
    </div>
    <fieldset class="line settings-options"><legend>Performance tests to track</legend>
      ${performanceTests.map(test=>`<label class="settings-check"><input type="checkbox" name="tests" value="${test.key}" ${team.tests.includes(test.key)?'checked':''}>${test.label}</label>`).join('')}
    </fieldset>
    <div class="line settings-options"><button type="button" data-view="liftSettings">Manage lifts</button>
      <button type="button" data-view="roster">Manage Off-Season Roster</button></div>
    </section>
    <section><h2>Player Visibility</h2>
      <label>Workout check-in weigh-in<select name="weighIn">${[['required','Required'],['optional','Optional'],['off','Off']].map(([value,label])=>option(value,label,team.weighIn)).join('')}</select></label>
      <fieldset class="line settings-options"><legend>Player views</legend>
        ${visibilityOptions.map(([key,label])=>`<label class="settings-check"><input type="checkbox" name="${key}" ${team.visibility[key]?'checked':''}>${label}</label>`).join('')}
      </fieldset>
    </section>
    <section><h2>Burpee Counter</h2>
      <p>A missed weigh-in on a posted workout day adds 50 burpees to the next workout’s display. Off-Season Sports excusals skip those days. Unpaid burpees carry forward, and checking a player’s box clears their full balance.</p>
      <div class="settings-fields">
        <label>Burpee counter<select name="burpeeCounterEnabled">${option('on','On',burpeeCounterEnabled()?'on':'off')}${option('off','Off',burpeeCounterEnabled()?'on':'off')}</select>
          <small>Turning it off hides the list and pauses new burpees. Saved balances carry over when you turn it back on.</small></label>
        <label>List name on Display Workout<input name="burpeeListName" maxlength="${burpeeNameLimit}" value="${safe(team.burpeeListName ?? defaultBurpeeListName)}" required></label>
      </div>
    </section>
    <button class="primary" id="save-team-settings">Save settings</button>
  </form>
  <section><h2>Change Coach Passcode</h2>
    <form id="coach-passcode-form">
      <div class="settings-fields">
        <label>Current Passcode<input name="currentPasscode" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" autocomplete="current-password" required></label>
        <label>New Passcode<input name="newPasscode" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" autocomplete="new-password" required></label>
        <label>Confirm New Passcode<input name="confirmation" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" autocomplete="new-password" required></label>
      </div>
      <button class="primary">Change Coach Passcode</button>
    </form>
  </section>
  <section><h2>Attendance Streaks</h2>
    <button type="button" class="remove-player" id="reset-attendance-streaks">Reset everyone’s attendance streaks</button>
  </section>`;
}
function teamLogo() {
  const {logo,name} = teamSettings();
  return logo ? `<img class="team-logo" src="${safe(logo)}" alt="${safe(name)} logo">` : '';
}
function refreshTeamBrand() {
  const {name,logo,primary,secondary} = teamSettings();
  const header = document.querySelector('#team-brand');
  header.innerHTML = `${logo ? teamLogo() : '<b>'+safe(name===defaultTeamSettings.name?'KFB':name.split(/\s+/).map(word=>word[0]).join('').slice(0,4).toUpperCase())+'</b>'}
    <div><strong>${safe(name===defaultTeamSettings.name?'Kings Football':name)}</strong><br>Weight Room Program</div>`;
  const root = document.documentElement;
  root.toggleAttribute('data-team-colors',primary!==defaultTeamSettings.primary || secondary!==defaultTeamSettings.secondary);
  root.style.setProperty('--team-primary',primary);
  root.style.setProperty('--team-secondary',secondary);
  root.style.setProperty('--team-on-primary',contrastingText(primary));
  for (const tier of strengthStandards) {
    const color = state.tierColors?.[tier.id];
    root.style.setProperty(`--tier-${tier.id}-color`,validColor(color)?color:'');
    root.style.setProperty(`--tier-${tier.id}-text`,validColor(color)?contrastingText(color):'');
  }
}
function contrastingText(color) {
  const [red,green,blue] = color.slice(1).match(/../g).map(channel=>{
    const value = parseInt(channel,16)/255;
    return value<=.04045 ? value/12.92 : ((value+.055)/1.055)**2.4;
  });
  const luminance = .2126*red+.7152*green+.0722*blue;
  return luminance>.179?'#000':'#fff';
}
function saveTeamLogo(logo) {
  const previous = state.settings;
  state.settings = {...teamSettings(),logo};
  if (!save()) {
    if (previous) state.settings = previous;
    else delete state.settings;
    return false;
  }
  refreshTeamBrand();
  const preview = document.querySelector('#team-logo-preview');
  preview.querySelector('img')?.remove();
  preview.insertAdjacentHTML('afterbegin',teamLogo());
  preview.hidden = !logo;
  return true;
}
async function uploadTeamLogo(input) {
  const file = input.files[0];
  if (!file) return;
  const status = document.querySelector('#team-logo-status');
  const supported = logoTypes.includes(file.type) || (!file.type && /\.(png|jpe?g|webp)$/i.test(file.name));
  if (!supported || file.size>logoUploadLimit) {
    status.textContent = 'Choose a PNG, JPEG, or WebP image up to 10 MB.';
    input.value = '';
    return;
  }
  const saveButton = document.querySelector('#save-team-settings');
  const removeButton = document.querySelector('#remove-team-logo');
  input.disabled = saveButton.disabled = removeButton.disabled = true;
  status.textContent = 'Saving logo…';
  const previousState = state;
  try {
    const source = await new Promise((resolve,reject)=>{
      const reader = new FileReader();
      reader.onload = ()=>resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const image = new Image();
    await new Promise((resolve,reject)=>{
      image.onload = resolve;
      image.onerror = reject;
      image.src = source;
    });
    if (!input.isConnected || view!=='settings' || !coachUnlocked || state!==previousState) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,224/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width = Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height = Math.max(1,Math.round(image.naturalHeight*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const logo = canvas.toDataURL('image/png');
    if (!validTeamSettings({...teamSettings(),logo})) throw Error('Invalid logo image');
    status.textContent = saveTeamLogo(logo) ? 'Logo saved. It now appears in the header and on player Performance Cards.' : 'The logo could not be saved in this browser.';
  } catch {
    status.textContent = 'The logo could not be opened. Try a different image file.';
  } finally {
    input.value = '';
    input.disabled = saveButton.disabled = removeButton.disabled = false;
  }
}
function saveTeamSettings(form) {
  const fields = new FormData(form);
  const enabled = fields.get('burpeeCounterEnabled')==='on';
  const history = teamSettings().burpeeCounterHistory ?? {};
  const settings = {
    name:fields.get('name').trim(), motto:fields.get('motto').trim(), logo:teamSettings().logo,
    primary:fields.get('primary'), secondary:fields.get('secondary'),
    groups:[...new Set(fields.get('groups').split(/\r?\n/).map(group=>group.trim()).filter(Boolean))],
    barbellIncrement:Number(fields.get('barbellIncrement')), dumbbellIncrement:Number(fields.get('dumbbellIncrement')),
    tests:fields.getAll('tests'), weighIn:fields.get('weighIn'),
    visibility:Object.fromEntries(visibilityOptions.map(([key])=>[key,fields.has(key)])),
    burpeeCounterEnabled:enabled, burpeeListName:fields.get('burpeeListName').trim(),
    burpeeCounterHistory:enabled===burpeeCounterEnabled() ? history : {...history,[checkInDate()]:enabled}
  };
  if (!validTeamSettings(settings)) {
    notice.textContent = 'Enter a team name, a list name, and valid setup values. Use up to 100 groups, each 40 characters or fewer.';
    return;
  }
  const previous = state.settings;
  state.settings = settings;
  if (!save('Settings saved.')) {
    state.settings = previous;
    return;
  }
  render();
}
function backup() {
  screen.innerHTML = `<button type="button" data-view="settings">Back to Settings</button>
  <h1>Backup</h1><p class="muted">Export or restore the lifting data saved in this browser.</p><div class="line"><button id="export">Export backup</button><label>Restore backup<input id="restore" type="file" accept=".json,application/json"></label></div>
  <section id="backup-panel" hidden><h2>Backup ready</h2>
    <div class="line"><button id="copy-backup" class="primary">Copy backup</button>
    <button type="button" id="share-backup" hidden>Share or save backup</button>
    <a id="download-backup" download="kfb-lifting-backup.json">Download JSON</a></div>
    <p id="backup-status" role="status">Copy the backup or download it as a file.</p>
    <label>Backup JSON<textarea id="backup-text" rows="6" readonly></textarea></label>
  </section>`;
}
function backupFile(json) {
  return new File([json],'kfb-lifting-backup.json',{type:'application/json'});
}
let editingLift = null;
function liftForm(exercise,index) {
  const equipment = exercise?.equipment ?? 'barbell';
  return `<form class="line player-fields lift-form" data-lift-form ${exercise?`data-edit-index="${index}"`:''}>
  <label>Lift name<input name="liftName" maxlength="60" value="${safe(exercise?.name??'')}" required></label>
  <label>Equipment<select name="equipment"><option value="barbell" ${equipment==='barbell'?'selected':''}>Barbell with plates</option><option value="dumbbell" ${equipment==='dumbbell'?'selected':''}>Dumbbells</option></select></label>
  <label data-dumbbell-step ${equipment==='dumbbell'?'':'hidden'}>Dumbbell increment (lb)<input name="increment" type="number" min="0.25" max="100" step="0.25" value="${exercise?.equipment==='dumbbell'?exercise.increment:teamSettings().dumbbellIncrement}"></label>
  <button class="primary">${exercise?'Save changes':'Add lift'}</button>${exercise?'<button type="button" id="cancel-lift-edit">Cancel</button>':''}</form>`;
}
function liftSettings() {
  screen.innerHTML = `<h1>Lifts</h1>
  <section><h2>Add a lift</h2>${liftForm()}</section>
  <section><h2>Manage lifts</h2>${state.exercises.map((entry,index)=>`<div class="review-row">
    <div class="line review-row">
      <div><strong>${safe(entry.name)}</strong><br><small>${entry.equipment==='barbell'?'Barbell with plates':`Dumbbells · ${entry.increment} lb increments`}${entry.archived?' · Archived':''}</small></div>
      <div class="line"><button type="button" data-edit-exercise="${index}" aria-label="Edit ${safe(entry.name)}" aria-expanded="${editingLift===index}">Edit</button>
      <button type="button" data-toggle-exercise="${index}">${entry.archived?'Restore':'Remove'}</button>
      <button type="button" class="remove-player" data-delete-exercise="${index}">Delete permanently</button></div>
    </div>
    ${editingLift===index?`<div id="lift-editor">${liftForm(entry,index)}<p class="muted">Saved max numbers stay as entered. Dumbbell maxes are per dumbbell.</p></div>`:''}
  </div>`).join('') || '<p>No lifts added.</p>'}</section>`;
}
function liftProgramItems() {
  const programs = [...Object.values(state.dailyWorkouts),...draftsByDate.values(),dailyDraft,copiedWorkout?.blocks??[]];
  return programs.flatMap(blocks=>blocks.flatMap(block=>block.items));
}
function permanentlyDeleteLift(index) {
  const exercise = state.exercises[index];
  if (!exercise || !confirm(`Permanently delete ${exercise.name} and its working and tested maxes? Linked exercises will keep their reps or time and lose their prescribed weights. Logged workout results stay in the Daily Lifting Report.`)) return;
  for (const item of liftProgramItems()) {
    if (item.lift===exercise.name) Object.assign(item,{lift:'',percentages:'',load:''});
  }
  state.exercises.splice(index,1);
  for (const player of state.roster) player.maxes.splice(index,1);
  for (const week of Object.values(state.testingWeeks)) {
    for (const [id,maxes] of Object.entries(week)) {
      maxes.splice(index,1);
      if (maxes.every(max=>max===null)) delete week[id];
    }
  }
  for (const [date,week] of Object.entries(state.testingWeeks)) {
    if (!Object.keys(week).length) delete state.testingWeeks[date];
  }
  for (const row of [...state.history,...state.tests]) {
    if (row.lift===exercise.name) row.deletedLift = true;
  }
  delete state.plans[exercise.name];
  lifts = liftNames(state);
  editingLift = null;
  save(`Deleted ${exercise.name}.`);
  render();
}
function renameLift(previous,name) {
  state.plans[name] = state.plans[previous];
  delete state.plans[previous];
  for (const row of [...state.history,...state.tests]) {
    if (!row.deletedLift && row.lift===previous) row.lift = name;
  }
  for (const item of liftProgramItems()) {
    if (item.lift!==previous) continue;
    item.lift = name;
    if (item.name===previous) item.name = name;
  }
}
function validExerciseName(name) {
  return typeof name === 'string' && Boolean(name.trim()) && name.length <= 60 && !(name in Object.prototype);
}
function validIncrement(value) {
  return Number.isFinite(value) && value >= 0.25 && value <= 100 && Number.isInteger(value * 4);
}
const playerPortalUrl = 'https://kfb-player-pilot.mirroredbracelet6.chatgpt.site';
function playerPortal() {
  const players = activeRoster();
  screen.innerHTML = `<h1>Player portal</h1><p><a href="${playerPortalUrl}" target="_blank" rel="noopener">Open player sign-in</a></p>
    <section><h2>Create or reset a player login</h2>
    <form id="player-login" class="line player-fields">
      <label>Player<select name="player" required><option value="">Choose player</option>${players.map(p=>`<option value="${p.id}">${strengthOption(p)}</option>`).join('')}</select></label>
      <label>Username<input name="username" required minlength="3" maxlength="40" autocomplete="off" autocapitalize="none"></label>
      <label>Password<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label>
      <button class="primary">Save login</button>
    </form><p class="muted">Give the player the sign-in link and credentials. Saving a new password signs out the previous session.</p></section>
    <section><h2>Publish a workout</h2>
    <form id="publish-workout">
      <label>Workout date<input type="date" name="date" value="${new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date())}" required></label>
      <fieldset><legend>Lifts</legend>${activeLifts().map((name,index)=>`<label><input type="checkbox" name="lifts" value="${safe(name)}" ${index===0?'checked':''}> ${safe(name)}</label>`).join('')}</fieldset>
      <p class="muted">Publish the checked lifts using their current workout sets and each player’s working max. Publishing again replaces that day’s workout.</p>
      <button class="primary">Publish to players</button>
    </form></section>`;
}
async function portalRequest(action,payload) {
  const response = await fetch('/api/players/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
async function submitPortal(form) {
  const fields = new FormData(form);
  const button = form.querySelector('button');
  button.disabled = true;
  notice.textContent = '';
  try {
    if (form.id === 'player-login') {
      const player = activeRoster().find(p=>String(p.id)===fields.get('player'));
      if (!player) throw Error('Choose a player.');
      const id = player.portalId ?? crypto.randomUUID();
      await portalRequest('account',{id,name:player.name,username:fields.get('username').trim().toLowerCase(),password:fields.get('password')});
      player.portalId = id;
      save(`Player login saved for ${player.name}.`);
      form.reset();
    } else {
      const selected = fields.getAll('lifts').filter(name=>activeLifts().includes(name));
      if (!selected.length) throw Error('Choose at least one lift.');
      const players = activeRoster().filter(p=>p.portalId).map(p=>({id:p.portalId,lifts:selected.map(name=>{
        const index = lifts.indexOf(name);
        return {name,sets:state.plans[name].map(set=>prescribe(p.maxes[index],set.percent,set.reps,state.exercises[index]))};
      })}));
      if (!players.length) throw Error('Create a player login first.');
      const {count} = await portalRequest('publish',{date:fields.get('date'),players});
      notice.textContent = `Workout published for ${count} player${count===1?'':'s'}.`;
    }
  } catch(error) {
    notice.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
let selectedPlayerId;
function home() {
  const team = teamSettings();
  const players = activeRoster().sort((a,b)=>
    rosterCollator.compare(lastName(a.name),lastName(b.name)) ||
    rosterCollator.compare(a.name,b.name) || a.id-b.id);
  screen.innerHTML = `<h1 class="home-title">${safe(team.name)} Strength Training</h1>
    ${team.motto ? `<p class="home-subtitle">${safe(team.motto)}</p>` : ''}
    <section><h2>Coach</h2><button class="primary" data-view="dailyLift">Coach dashboard</button></section>
    <section><h2>Players</h2><div class="line">${playerVisibility('leaderboards')?'<button data-view="homeLeaderboard">Leaderboard</button>':''}<button data-view="homeLiftingTiers">Lifting Tiers</button></div><p>Choose your name to see your workout weights.</p>
      <div class="player-picker">${players.map(player=>`<button data-open-player="${player.id}">${strengthBadge(player)}</button>`).join('')}</div>
      ${players.length ? '' : '<p class="muted">There are no active players on this device. Add players under Coach → Off-Season Roster.</p>'}
    </section>`;
}
const checkInDate = (date=new Date()) => new Intl.DateTimeFormat('en-CA',{
  timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit'
}).format(date);
function attendanceStreak(playerId,today=checkInDate()) {
  const attended = new Set(state.attendance.filter(entry=>entry.playerId===playerId).map(entry=>entry.date));
  const cutoff = state.attendanceStreakResetDate ?? '';
  const postedDays = Object.keys(state.dailyWorkouts).filter(date=>date>cutoff &&
    (date<today || (date===today && attended.has(date)))).sort().reverse();
  let streak = 0;
  for (const date of postedDays) {
    if (!attended.has(date)) break;
    streak++;
  }
  return streak;
}
let selectedWorkoutDate;
let attendanceSetupOpen = false;
function playerCheckIn() {
  const player = activeRoster().find(p=>p.id===selectedPlayerId);
  if (!player) { view = 'home'; render(); return; }
  const today = checkInDate();
  const date = selectedWorkoutDate || today;
  const entry = state.attendance.find(record=>record.playerId===player.id && record.date===date);
  const weighIn = teamSettings().weighIn;
  screen.innerHTML = `<button data-view="home">Back to home</button>
    <h1>${strengthBadge(player)}</h1><section>
    <div class="line performance-heading"><h2>Workout check-in</h2>${playerVisibility('performanceCard')?'<button data-view="playerPerformanceCard">Performance Card</button>':''}</div>
    <form id="player-check-in" class="line player-fields">
      <label>Workout date<input name="date" type="date" value="${date}" max="${today}" required></label>
      ${weighIn==='off'?'':`<label>Body weight (lb)${weighIn==='optional'?' (optional)':''}<input name="weight" type="number" min="0.1" max="1500" step="0.1" inputmode="decimal" value="${entry?.weight??''}" ${weighIn==='required'?'required':''}></label>`}
      <button class="primary">Check in and open workout</button>
    </form></section>`;
}
function personalRecord(dates, read, lowerIsBetter = false) {
  let best;
  for (const date of dates) {
    const value = read(date);
    if (!Number.isFinite(value) || value <= 0) continue;
    if (!best || (lowerIsBetter ? value < best.value : value > best.value)) best = {date,value};
  }
  return best;
}
function playerPerformanceCard() {
  const player = activeRoster().find(p=>p.id===selectedPlayerId);
  if (!player) { view = 'home'; render(); return; }
  const streak = attendanceStreak(player.id);
  const newStickers = (player.helmetStickers ?? []).filter(sticker=>sticker.unread);
  const dates = testingDates().reverse();
  const tierDate = latestStrengthTestDate();
  const tierIndices = strengthLiftIndices();
  const currentTier = strengthTier(player,tierDate,tierIndices);
  const showLiftRecords = playerVisibility('liftRecords');
  const nextTier = showLiftRecords ? (currentTier ? strengthStandards[strengthStandards.indexOf(currentTier)-1] : strengthStandards.at(-1)) : undefined;
  const weightClass = strengthWeightClass(player.weight);
  const targets = nextTier && weightClass ? strengthTargets(nextTier,weightClass) : [];
  const display = (value,unit) => Number.isFinite(value) && value>0 ? `${value} ${unit}` : '—';
  const showRecord = (record,unit) => record ? `${display(record.value,unit)} <small>· ${shortDate(record.date)}</small>` : '—';
  const liftRows = state.exercises.map((exercise,index)=>{
    if (dumbbellEstimateRules.some(rule=>rule.matches(exercise.name) &&
      (rule.id==='split-squat' || exercise.equipment==='dumbbell'))) return '';
    const best = personalRecord(dates,date=>testedMax(date,player.id,index));
    const working = player.maxes[index];
    if (exercise.archived && !best && !working) return '';
    const unit = equipmentLabel(index);
    const target = targets[tierIndices.indexOf(index)];
    let targetCell = '—';
    if (target!==undefined) {
      const met = best && meetsStrengthTarget(best.value,target);
      const status = met ? '✓ Met' : best ? `${Number((target-best.value).toFixed(8))} lb to go` : 'No tested max';
      targetCell = `<span class="performance-tier-target performance-target-${nextTier.id}">${target} lb</span>
        <small class="performance-tier-status${met?' performance-target-met':''}">${status}</small>`;
    }
    return `<tr><th scope="row">${safe(exercise.name)}</th>${showLiftRecords?`<td>${showRecord(best,unit)}</td>`:''}
      ${nextTier?`<td>${targetCell}</td>`:''}<td>${display(working,unit)}</td></tr>`;
  }).join('');
  const testRows = playerVisibility('performanceResults') ? trackedTests().map(({key,label})=>{
    const isTimed = key==='fortyTime';
    const best = personalRecord(dates,date=>performanceResult(date,player.id,key),isTimed);
    return `<tr><th scope="row">${label}</th><td>${showRecord(best,isTimed?'sec':'in')}</td></tr>`;
  }).join('') : '';
  const latestCheckIn = state.attendance.reduce((latest,entry)=>
    entry.playerId===player.id && Number.isFinite(entry.weight) && entry.weight>0 && (!latest || entry.date>latest.date) ? entry : latest, null);
  screen.innerHTML = `<button data-view="home">Back to home</button>
    <h1 class="performance-player-name">${strengthBadge(player,tierDate,tierIndices)}</h1>
    ${playerTabs('playerPerformanceCard')}
    <section class="performance-card"><div class="line performance-heading">
      <div class="line performance-card-brand">${teamLogo()}<div class="line performance-card-titles">
        <div><p class="performance-card-team">${safe(teamSettings().name)}</p><h2>Performance Card</h2></div>
        <span class="attendance-streak">Attendance streak <strong>${streak} ${streak===1?'day':'days'}</strong></span></div></div>
      <button data-view="playerCheckIn">Workout check-in</button></div>
      ${newStickers.length ? `<p class="new-sticker-alert" tabindex="-1" role="status"><strong>You earned ${newStickers.length===1?'a new helmet sticker':newStickers.length+' new helmet stickers'}!</strong> Tap a highlighted star to read your coach’s message.</p>` : ''}
      ${player.helmetStickers?.length ? `<div class="line helmet-stickers" role="group" aria-label="Helmet stickers">
        ${player.helmetStickers.map((sticker,index)=>`<button type="button" class="helmet-sticker${sticker.unread?' new-helmet-sticker':''}" data-view-sticker="${index}" aria-haspopup="dialog" aria-label="Read ${sticker.unread?'new ':''}helmet sticker ${index+1}"><span aria-hidden="true">★</span></button>`).join('')}
      </div>` : ''}
      ${playerVisibility('measurements')?`<dl class="line performance-measurements">
        <div><dt>Height</dt><dd>${display(player.height,'in')}</dd></div>
        <div><dt>Roster weight</dt><dd>${display(player.weight,'lb')}</dd></div>
        ${latestCheckIn ? `<div><dt>Latest weigh-in</dt><dd>${showRecord({value:latestCheckIn.weight,date:latestCheckIn.date},'lb')}</dd></div>` : ''}
      </dl>`:''}
      ${nextTier && !weightClass ? '<p class="muted">Add a roster weight to see the next tier targets.</p>' : ''}
      ${liftRows ? `<div class="table"><table>
        <thead><tr><th scope="col">Lift</th>${showLiftRecords?'<th scope="col">Best tested max</th>':''}
          ${nextTier?`<th scope="col">${safe(strengthTierName(nextTier))} target${weightClass && playerVisibility('measurements')?`<br><small>${weightClass} lb weight class</small>`:''}</th>`:''}
          <th scope="col">Current working max</th></tr></thead>
        <tbody>${liftRows}</tbody></table></div>` : ''}
      ${testRows?`<div class="table performance-tests"><table>
        <thead><tr><th scope="col">Performance test</th><th scope="col">Personal record</th></tr></thead>
        <tbody>${testRows}</tbody></table></div>`:''}
    </section>
    <dialog id="sticker-message-dialog" class="sticker-dialog" aria-labelledby="sticker-message-heading">
      <h2 id="sticker-message-heading">Helmet Sticker</h2>
      <p class="muted" id="sticker-message-date"></p>
      <p class="sticker-message" id="sticker-message-text"></p>
      <button type="button" data-close-sticker-dialog>Close</button>
    </dialog>`;
  if (newStickers.length) {
    for (const sticker of newStickers) delete sticker.unread;
    save();
    screen.querySelector('.new-sticker-alert')?.focus();
  }
}
function attendanceColumn(title, players, row, empty, className, dropTarget = '') {
  return `<section class="attendance-column ${className}" ${dropTarget ? `data-attendance-drop="${dropTarget}"` : ''}>
    <h2>${title}<span class="attendance-count">${players.length}</span></h2>
    ${players.length ? `<ul class="attendance-list">${players.map(row).join('')}</ul>` : `<p class="muted">${empty}</p>`}
  </section>`;
}
function attendance() {
  const roster = activeRoster().sort((a,b)=>rosterCollator.compare(lastName(a.name),lastName(b.name)) ||
    rosterCollator.compare(a.name,b.name) || a.id-b.id);
  const expected = roster.filter(player=>!player.offSeasonSport);
  const excused = roster.filter(player=>player.offSeasonSport);
  if (attendanceSetupOpen) {
    const setupColumn = (title,players,destination,action,style,empty)=>attendanceColumn(title,players,player=>`
      <li draggable="true" data-attendance-drag="${player.id}">
        <span>${safe(player.name)}</span>
        <button type="button" data-attendance-move="${player.id}" aria-label="${action} ${safe(player.name)}">${action}</button>
      </li>`,empty,style,destination);
    screen.innerHTML = `<div class="line attendance-heading"><h1>Attendance Setup</h1>
      <button class="primary" type="button" id="attendance-setup">Done</button></div>
      <p>Drag players between lists or use the buttons. Players in Off-Season Sports are excused from this attendance board.</p>
      <div class="attendance-board attendance-setup">
        ${setupColumn('Roster',expected,'roster','Excuse','attendance-expected','No players expected.')}
        ${setupColumn('Off-Season Sports',excused,'sports','Return to roster','attendance-excused','No players excused.')}
      </div>`;
    return;
  }
  const today = checkInDate();
  const checkIns = new Map(state.attendance.filter(entry=>entry.date===today).map(entry=>[entry.playerId,entry]));
  const weighedIn = expected.filter(player=>checkIns.has(player.id));
  const absent = expected.filter(player=>!checkIns.has(player.id));
  const fullDate = new Intl.DateTimeFormat('en-US',{dateStyle:'full',timeZone:'UTC'}).format(new Date(today));
  screen.innerHTML = `<div class="line attendance-heading"><h1>Attendance</h1>
      <button type="button" id="attendance-setup">Attendance Setup</button></div>
      <p class="attendance-date"><time datetime="${today}">${fullDate}</time>
        ${excused.length ? `<span class="muted"> · ${excused.length} excused</span>` : ''}</p>
      <div class="attendance-board">
        ${attendanceColumn('Weighed In',weighedIn,player=>{
          const weight = checkIns.get(player.id).weight;
          return `<li><span>${safe(player.name)}</span>${weight==null ? '' : `<small>${safe(weight)} lb</small>`}</li>`;
        },'No check-ins today.','attendance-present')}
        ${attendanceColumn('Absent',absent,player=>`<li><span>${safe(player.name)}</span></li>`,'No players absent.','attendance-absent')}
      </div>`;
}
function moveAttendancePlayer(id, excused) {
  if (view!=='attendance' || !coachUnlocked || !attendanceSetupOpen) return;
  const player = activeRoster().find(entry=>entry.id===id);
  if (!player || Boolean(player.offSeasonSport)===excused) return;
  const previousHistory = player.burpeeSportHistory;
  player.burpeeSportHistory = {
    ...(previousHistory ?? {'0001-01-01':Boolean(player.offSeasonSport)}),
    [checkInDate()]:excused
  };
  if (excused) player.offSeasonSport = true;
  else delete player.offSeasonSport;
  if (!save(`${player.name} ${excused ? 'moved to Off-Season Sports' : 'returned to attendance'}.`)) {
    if (previousHistory) player.burpeeSportHistory = previousHistory;
    else delete player.burpeeSportHistory;
    if (excused) delete player.offSeasonSport;
    else player.offSeasonSport = true;
    return;
  }
  render();
  screen.querySelector(`[data-attendance-move="${id}"]`)?.focus({preventScroll:true});
}
const attendanceDragType = 'application/x-kfb-attendance-player';
screen.addEventListener('dragstart', event=>{
  const row = event.target.closest('[data-attendance-drag]');
  if (!row || !coachUnlocked) return;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData(attendanceDragType,row.dataset.attendanceDrag);
});
function allowAttendanceDrop(event) {
  const column = event.target.closest('[data-attendance-drop]');
  if (!column || !event.dataTransfer.types.includes(attendanceDragType)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  column.classList.add('attendance-drop-active');
}
screen.addEventListener('dragenter',allowAttendanceDrop);
screen.addEventListener('dragover',allowAttendanceDrop);
screen.addEventListener('dragleave', event=>{
  const column = event.target.closest('[data-attendance-drop]');
  if (column && !column.contains(event.relatedTarget)) column.classList.remove('attendance-drop-active');
});
screen.addEventListener('dragend', ()=>{
  screen.querySelectorAll('.attendance-drop-active').forEach(column=>column.classList.remove('attendance-drop-active'));
});
screen.addEventListener('drop', event=>{
  const column = event.target.closest('[data-attendance-drop]');
  const id = event.dataTransfer.getData(attendanceDragType);
  if (!column || !id) return;
  event.preventDefault();
  column.classList.remove('attendance-drop-active');
  moveAttendancePlayer(Number(id),column.dataset.attendanceDrop==='sports');
});
function playerResultSession(name,assignmentKey,date=selectedWorkoutDate) {
  return state.history.find(session=>!session.deletedLift && session.workoutDate===date && session.lift===name && session.assignmentKey===assignmentKey);
}
let leaderboardCategory = 0;
const positionGroups = ['QB','RB','WR','OL','DL','LB','DB','K'];
let leaderboardPosition = '';
function playerTabs(active) {
  return `<div class="line player-tabs" role="navigation" aria-label="Player views">
    <button data-view="playerWorkout" aria-current="${active==='playerWorkout'}">Workout</button>
    ${playerVisibility('leaderboards')?`<button data-view="playerLeaderboard" aria-current="${active==='playerLeaderboard'}">Leaderboard</button>`:''}
    ${playerVisibility('performanceCard')?`<button data-view="playerPerformanceCard" aria-current="${active==='playerPerformanceCard'}">Performance Card</button>`:''}
  </div>`;
}
const strengthStandards = [
  {id:'champion',label:'King’s Champion',color:'#161315',multipliers:[1.65,2,2.5,1.25]},
  {id:'knight',label:'Knight',color:'#a20f23',multipliers:[1.45,1.75,2.25,1.15]},
  {id:'squire',label:'Squire',color:'#ffffff',multipliers:[1.25,1.5,2,1]}
];
const maxTierNameLength = 40;
const validTierName = name => typeof name==='string' && Boolean(name.trim()) && name.length<=maxTierNameLength;
const strengthTierName = tier => tier ? state.tierNames?.[tier.id] ?? tier.label : 'Unqualified';
const trapBarLiftName = 'Trap Bar Dead Lift';
const strengthLifts = [
  ['Bench','Bench Press'], ['Squat','Back Squat'],
  [trapBarLiftName,'Trap Bar DL','Trap Bar','Deadlift','Dead Lift'],
  ['Hang Clean','Clean']
];
const tierReferenceWeights = {
  squire: [[200,240,320,160],[215,255,340,170],[225,270,360,180],[240,285,380,190],[250,300,400,200]],
  knight: [[230,280,360,185],[245,300,385,195],[260,315,405,205],[275,335,430,220],[290,350,450,230]],
  champion: [[265,320,400,200],[280,340,425,215],[295,360,450,225],[315,380,475,240],[330,400,500,250]]
};
const strengthWeightClasses = [160,170,180,190,200];
function liftingTiers() {
  const columns = ['Bench','Squat',trapBarLiftName,'Hang Clean'];
  const canEdit = view==='liftingTiers' && coachUnlocked;
  screen.innerHTML = `${view === 'homeLiftingTiers' ? '<button data-view="home">Back to home</button>' : ''}<h1>Lifting Tiers</h1>
    <p class="muted">Badges use the rounded lifting targets shown below. Body weight rounds down to the nearest 10 lb, with a 160 lb minimum and a 200 lb cap.</p>
    ${[...strengthStandards].reverse().map(tier=>{
      const name = safe(strengthTierName(tier));
      return `<section aria-label="${name}">
      <div class="line tier-heading">
        <h2><span class="tier-name tier-${tier.id}">${name}</span></h2>
        ${canEdit ? `<button type="button" class="tier-edit" data-edit-tier="${tier.id}" aria-label="Edit ${name} tier" aria-controls="edit-tier-${tier.id}" aria-expanded="false">Edit</button>` : ''}
      </div>
      ${canEdit ? `<form class="line player-fields" id="edit-tier-${tier.id}" data-tier-name-form="${tier.id}" hidden>
        <label>Tier name<input name="tierName" value="${name}" maxlength="${maxTierNameLength}" required></label>
        <label>Tier color<input class="tier-color" name="tierColor" type="color" value="${safe(state.tierColors?.[tier.id] ?? tier.color)}"></label>
        <button class="primary">Save tier</button>
      </form>` : ''}
      <div class="table"><table class="tier-reference">
        <thead><tr><th scope="col">Body Weight</th>${columns.map((name,index)=>`<th scope="col">${name}<br><small>${tier.multipliers[index].toFixed(2)}×</small></th>`).join('')}</tr></thead>
        <tbody>${strengthWeightClasses.map(weightClass=>`<tr><th scope="row">${weightClass}s</th>${strengthTargets(tier,weightClass).map(weight=>`<td>${weight}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div></section>`;
    }).join('')}`;
}
function strengthLiftIndices() {
  const normalize = name => name.toLowerCase().replace(/[\s-]+/g,'');
  return strengthLifts.map(names=>{
    for (const name of names) {
      const index = state.exercises.findIndex(exercise=>!exercise.archived && normalize(exercise.name)===normalize(name));
      if (index>=0) return index;
    }
    return -1;
  });
}
const latestStrengthTestDate = () => Object.keys(state.testingWeeks).sort().at(-1);
function standardizeTrapBarName() {
  const index = strengthLiftIndices()[2];
  const exercise = state.exercises[index];
  if (!exercise || exercise.name===trapBarLiftName ||
      lifts.some(name=>name.toLowerCase()===trapBarLiftName.toLowerCase())) return false;
  renameLift(exercise.name,trapBarLiftName);
  exercise.name = trapBarLiftName;
  lifts = liftNames(state);
  return true;
}
function strengthWeightClass(weight) {
  if (!Number.isFinite(weight) || weight<=0) return null;
  return Math.min(200,Math.max(160,Math.floor(weight/10)*10));
}
const strengthTargets = (tier,weightClass) => tierReferenceWeights[tier.id][strengthWeightClasses.indexOf(weightClass)];
const meetsStrengthTarget = (max,target) => max>=target-1e-10;
function strengthTier(player,date,indices) {
  const weightClass = strengthWeightClass(player.weight);
  if (!weightClass) return undefined;
  const maxes = indices.map(index=>index>=0 ? testedMax(date,player.id,index) : null);
  if (maxes.some(max=>!Number.isFinite(max) || max<=0)) return undefined;
  return strengthStandards.find(tier=>strengthTargets(tier,weightClass).every((target,index)=>
    meetsStrengthTarget(maxes[index],target)));
}
function strengthBadge(player,date=latestStrengthTestDate(),indices=strengthLiftIndices()) {
  const tier = strengthTier(player,date,indices);
  return `<span class="tier-name tier-${tier?.id??'unqualified'}"><span>${safe(player.name)}</span>
    <span class="tier-badge">${tier ? '<span aria-hidden="true">◆</span> ' : ''}${safe(strengthTierName(tier))}</span>
  </span>`;
}
function strengthOption(player) {
  const tier = strengthTier(player,latestStrengthTestDate(),strengthLiftIndices());
  return `${safe(player.name)} · ${safe(strengthTierName(tier))}`;
}
function recordPlayer(record) {
  let player = rosterPlayerForResult(record);
  if (!player && record.playerId == null && record.rack == null) {
    const matches = state.roster.filter(candidate=>candidate.name===record.name);
    if (matches.length===1) player = matches[0];
  }
  return player;
}
function recordBadge(record) {
  return strengthBadge({...recordPlayer(record),name:record.name});
}
function positionGroupControl(id, selected) {
  return `<label>Position group<select id="${id}"><option value="">Whole Team</option>
    ${positionGroups.map(position=>`<option value="${position}" ${position===selected?'selected':''}>${position}</option>`).join('')}</select></label>`;
}
function playersInPositionGroup(position, roster = activeRoster()) {
  if (!position) return roster;
  const nameKey = name=>name.trim().toLocaleLowerCase().replace(/\s+/g,' ');
  const masterByName = new Map();
  for (const player of state.masterRoster ?? []) {
    if (player.archived) continue;
    const name = nameKey(player.name);
    masterByName.set(name,masterByName.has(name) ? null : player);
  }
  const rosterNameCounts = new Map();
  for (const player of roster) {
    const name = nameKey(player.name);
    rosterNameCounts.set(name,(rosterNameCounts.get(name) ?? 0)+1);
  }
  return roster.filter(player=>{
    const name = nameKey(player.name);
    const master = masterByName.get(name);
    return rosterNameCounts.get(name)===1 && master && masterPositionFields.some(({key})=>
      master[key]?.trim().toUpperCase()===position);
  });
}
function leaderboard() {
  const playerMode = view === 'playerLeaderboard';
  const latestDate = testingDates().at(-1);
  const liftTestDate = latestStrengthTestDate();
  const tierIndices = strengthLiftIndices();
  const fourLiftTotal = player=>{
    const maxes = tierIndices.map(index=>testedMax(liftTestDate,player.id,index));
    return maxes.every(max=>Number.isFinite(max) && max>0)
      ? maxes.reduce((total,max)=>total+max,0)
      : null;
  };
  const categories = [
    ...activeLifts().map(name=>{
      const index = lifts.indexOf(name);
      return {label:`${name} (${equipmentLabel(index)})`,read:player=>testedMax(latestDate,player.id,index)};
    }),
    ...trackedTests().map(({key,label})=>({label,visibility:'performanceResults',lowerIsBetter:key==='fortyTime',read:player=>performanceResult(latestDate,player.id,key)})),
    {
      label:'Four-Lift Total (lb)',
      date:liftTestDate,
      read:fourLiftTotal,
      description:'Bench, Squat, Clean, and Trap Bar Dead Lift. Players need a tested max for all four lifts in this round to rank.'
    },
    {
      label:'Pound For Pound Strongest',
      date:liftTestDate,
      read:player=>{
        if (!Number.isFinite(player.weight) || player.weight<=0) return null;
        const total = fourLiftTotal(player);
        return total===null ? null : total/player.weight;
      },
      format:value=>value.toFixed(2)+'×',
      description:'Four-lift tested total divided by roster body weight. Players need all four results from this round and a recorded body weight to rank.'
    },
    {label:'Helmet Stickers', visibility:'stickerStandings', content:helmetStickerStandings}
  ];
  const visibleCategories = categories.map((category,index)=>({...category,index})).filter(category=>
    view==='leaderboard' || !category.visibility || playerVisibility(category.visibility));
  if (!visibleCategories.some(category=>category.index===leaderboardCategory)) leaderboardCategory = visibleCategories[0]?.index;
  if (leaderboardCategory===undefined) {
    screen.innerHTML = `${view!=='leaderboard'?'<button data-view="home">Back to home</button>':''}
      ${playerMode?playerTabs('playerLeaderboard'):''}<h1>Leaderboard</h1><p>No leaderboard categories are available.</p>`;
    return;
  }
  const category = categories[leaderboardCategory];
  const date = Object.hasOwn(category,'date') ? category.date : latestDate;
  const players = playersInPositionGroup(leaderboardPosition);
  const rows = date && category.read ? players.map(player=>({player,value:category.read(player)}))
    .filter(row=>Number.isFinite(row.value))
    .sort((a,b)=>(category.lowerIsBetter?a.value-b.value:b.value-a.value)||a.player.name.localeCompare(b.player.name)) : [];
  let rank = 0;
  const tableRows = rows.map(({player,value},index)=>{
    if (index===0 || rows[index-1].value!==value) rank = index+1;
    return `<tr class="${playerMode && player.id===selectedPlayerId?'leaderboard-you':''}"><td>${rank}</td>
      <th scope="row">${strengthBadge(player,latestStrengthTestDate(),tierIndices)}${playerMode && player.id===selectedPlayerId?' <small>(You)</small>':''}</th>
      <td>${category.format ? category.format(value) : category.lowerIsBetter ? value.toFixed(2) : value}</td></tr>`;
  }).join('');
  screen.innerHTML = `${view !== 'leaderboard' ? '<button data-view="home">Back to home</button>' : ''}
    ${playerMode ? playerTabs('playerLeaderboard') : ''}
    <h1>Leaderboard</h1><section>
    ${date && category.read ? `<p class="muted">Latest testing round · ${shortDate(date)}</p><p class="muted">Strength badges use the player’s body-weight category and latest tested maxes across all four qualifying lifts.</p>` : ''}
    <div class="line"><label>Category<select id="leaderboard-category">${visibleCategories.map(({label,index})=>`<option value="${index}" ${index===leaderboardCategory?'selected':''}>${safe(label)}</option>`).join('')}</select></label>
    ${positionGroupControl('leaderboard-position',leaderboardPosition)}</div>
    ${leaderboardPosition && !players.length ? `<p>No players are assigned to ${leaderboardPosition} on the Master Roster and matched to the Off-Season Roster.</p>`
      : category.content ? category.content(players) : latestDate ? `
      ${category.description ? `<p class="muted">${safe(category.description)}</p>` : ''}
      ${rows.length ? `<div class="table test-table"><table class="leaderboard-table"><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">${safe(category.label)}</th></tr></thead><tbody>${tableRows}</tbody></table></div>` : '<p>No results for this category in the latest testing round.</p>'}` : '<p>Enter testing results under Off-Season Roster to start the leaderboard.</p>'}
    </section>`;
}
state.dailyWorkouts ??= {};
const usesDatedWorkouts = () => Boolean(state.deletedWorkoutDates?.length || Object.keys(state.dailyWorkouts).length);
let dailyDate = '';
let dailyDraft = [];
let copiedWorkout;
const draftsByDate = new Map();
let calendarMonth = '';
let calendarOpen = false;
let reportDate = '';
function workoutResultDate(session) {
  if (validTestDate(session.workoutDate)) return session.workoutDate;
  const timestamp = new Date(session.date);
  return Number.isFinite(timestamp.getTime()) ? checkInDate(timestamp) : '';
}
function reportWorkoutDates() {
  const deletedWithCheckIns = state.attendance.filter(entry=>state.deletedWorkoutDates?.includes(entry.date)).map(entry=>entry.date);
  return new Set([...Object.keys(state.dailyWorkouts),...state.history.map(workoutResultDate).filter(Boolean),...deletedWithCheckIns]);
}
function reportCalendarDate() {
  const today = checkInDate();
  const dates = [...reportWorkoutDates()].sort();
  return reportDate || dates.findLast(date=>date<=today) || dates[0] || today;
}
function calendarMarkup(selected, {reportDates, monthDate=selected}={}) {
  const month = calendarMonth || monthDate.slice(0,7);
  const first = new Date(month+'-01T00:00:00Z');
  const title = new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
  const days = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  return `<details class="workout-calendar" ${calendarOpen || reportDates?'open':''}>
    <summary>Workout calendar${selected?' · '+shortDate(selected):''}</summary>
    <div class="calendar-body">
      <div class="line calendar-heading"><button type="button" data-calendar-step="-1" aria-label="Previous month">‹</button>
        <strong aria-live="polite">${title}</strong><button type="button" data-calendar-step="1" aria-label="Next month">›</button></div>
      <div class="calendar-grid">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day=>`<small>${day}</small>`).join('')}
        ${'<span></span>'.repeat(first.getUTCDay())}
        ${Array.from({length:days},(_,index)=>{
          const day = index+1;
          const date = month+'-'+String(day).padStart(2,'0');
          const posted = Object.hasOwn(state.dailyWorkouts,date);
          const available = reportDates ? reportDates.has(date) : posted;
          return `<button type="button" class="${available?'calendar-posted':''}" data-workout-date="${date}" aria-current="${selected===date?'date':'false'}" aria-label="${shortDate(date)}${posted?', workout posted':available?', saved workout activity':''}" ${reportDates && !available?'disabled':''}>${day}</button>`;
        }).join('')}</div>
      <p class="muted"><span class="calendar-key" aria-hidden="true"></span> ${reportDates?'Posted workout or saved activity':'Workout posted'}</p>
    </div></details>`;
}
function chooseWorkoutDate(date) {
  if (!validTestDate(date)) return;
  if (view==='dailyLift') openDailyDate(date);
  else if (view==='playerWorkout') selectedWorkoutDate = date;
  else if (view==='dailyLiftingReport') {
    if (!coachUnlocked || !reportWorkoutDates().has(date)) return;
    reportDate = date;
  }
  calendarMonth = date.slice(0,7);
  calendarOpen = false;
  render();
  document.querySelector(view==='dailyLiftingReport' ? `[data-workout-date="${date}"]` : '.workout-calendar summary')?.focus();
}

const emptyMovement = () => ({id:crypto.randomUUID(),name:'',dose:'',lift:'',percentages:'',load:''});
const emptyBlock = () => ({name:'',rounds:4,items:[emptyMovement()]});
function openDailyDate(date) {
  if (date===dailyDate) return;
  if (dailyDate) draftsByDate.set(dailyDate,dailyDraft);
  dailyDate = date;
  dailyDraft = draftsByDate.get(date) ?? structuredClone(state.dailyWorkouts[date] ?? [emptyBlock()]);
}
function dailyLift() {
  if (!dailyDate) openDailyDate(checkInDate());
  const posted = Boolean(state.dailyWorkouts[dailyDate]);
  screen.innerHTML = `<h1 class="controls">Lift Programming</h1><section class="controls">
    ${calendarMarkup(dailyDate)}
    <div class="line">
      <button type="button" data-daily-action="copy">Copy workout</button>
      <button type="button" data-daily-action="paste" ${!copiedWorkout || copiedWorkout.date===dailyDate?'disabled':''}>Paste workout</button>
      ${posted ? '<button type="button" id="delete-posted-workout" class="remove-player" aria-controls="workout-delete-confirmation" aria-expanded="false">Delete workout</button>' : ''}
      ${posted ? '<button type="button" id="display-posted-workout">Display workout</button>' : ''}
    </div>
    ${posted ? `<div id="workout-delete-confirmation" class="daily-player-item" hidden>
      <p>Delete the posted workout and any unsaved edits for <strong>${shortDate(dailyDate)}</strong>? Players will no longer see the workout. Logged attendance and results will stay in Reports.</p>
      <div class="line"><button type="button" class="remove-player" id="confirm-workout-delete">Confirm delete</button>
        <button type="button" id="cancel-workout-delete">Cancel</button></div>
    </div>` : ''}
    ${copiedWorkout ? `<p class="muted">Copied from ${shortDate(copiedWorkout.date)}. Pick another date to paste.</p>` : ''}
    <p class="muted">${state.dailyWorkouts[dailyDate]?'Posted for this date. Edit the workout below and save your changes.':'Build and submit a workout for this date.'}</p></section>
    <form id="daily-lift-form" class="controls">${dailyDraft.map((block,b)=>`<section class="daily-block"><h2>Block ${b+1}</h2>
      <div class="line"><label>Block name<input data-daily-block="${b}" data-field-name="name" value="${safe(block.name)}" placeholder="Optional"></label>
      <label>Rounds<input type="number" min="1" max="20" required data-daily-block="${b}" data-field-name="rounds" value="${block.rounds}"></label>
      <button type="button" data-daily-action="remove-block" data-block="${b}" ${dailyDraft.length===1?'disabled':''}>Remove block</button></div>
      ${block.items.map((item,i)=>`<div class="line daily-movement">
        <label>Exercise<input required data-daily-block="${b}" data-item="${i}" data-field-name="name" value="${safe(item.name)}"></label>
        <label>Reps or time<input required data-daily-block="${b}" data-item="${i}" data-field-name="dose" value="${safe(item.dose)}" placeholder="5, 5/5, or 15 sec each"></label>
        <label>Link to a lift<select data-daily-block="${b}" data-item="${i}" data-field-name="lift"><option value="">No linked lift</option>
        ${[...new Set([...activeLifts(),...(item.lift?[item.lift]:[])])].map(name=>`<option value="${safe(name)}" ${name===item.lift?'selected':''}>${safe(name)}</option>`).join('')}</select></label>
        ${item.lift ? `<label>Percentages<input required data-daily-block="${b}" data-item="${i}" data-field-name="percentages" value="${safe(item.percentages)}" placeholder="65, 70, 75, 80"></label>` :
          `<label>Fixed load<input data-daily-block="${b}" data-item="${i}" data-field-name="load" value="${safe(item.load)}" placeholder="Optional, e.g. 35 lb DB"></label>`}
        <button type="button" data-daily-action="remove-item" data-block="${b}" data-item="${i}" ${block.items.length===1?'disabled':''}>Remove exercise</button>
      </div>`).join('')}
      <button type="button" data-daily-action="add-item" data-block="${b}">Add exercise</button>
    </section>`).join('')}
    <div class="line"><button type="button" data-daily-action="add-block">Add block</button><button class="primary">${state.dailyWorkouts[dailyDate]?'Save changes':'Submit workout'}</button>
    ${state.dailyWorkouts[dailyDate]?`<button type="button" id="toggle-program-cards">${showProgramCards?'Hide':'View'} workout cards</button>`:''}</div></form>
    ${coachProgramCards()}`;
}
function burpeeBalances(workoutDate, today = checkInDate()) {
  if (!burpeeCounterEnabled()) return {priorDate:'',balances:[]};
  const dates = Object.keys(state.dailyWorkouts).filter(date=>date<workoutDate).sort();
  const priorDate = dates.at(-1);
  if (!priorDate || priorDate>today) return {priorDate:'',balances:[]};
  const start = state.burpeeTrackingStartDate ?? priorDate;
  const changes = Object.entries(teamSettings().burpeeCounterHistory ?? {}).sort(([a],[b])=>b.localeCompare(a));
  const trackedDates = dates.filter(date=>date>=start && (changes.find(([changed])=>changed<=date)?.[1] ?? true));
  const weights = recordedBodyWeights();
  const balances = activeRoster().sort(compareMasterNames).flatMap(player=>{
    const excusals = Object.entries(player.burpeeSportHistory ?? {}).sort(([a],[b])=>b.localeCompare(a));
    const missed = trackedDates.filter(date=>date>(player.burpeesClearedThrough ?? '') &&
      !weights.get(player.id)?.has(date) &&
      !(excusals.find(([changed])=>changed<=date)?.[1] ?? player.offSeasonSport));
    return missed.length ? [{player,count:missed.length*50}] : [];
  });
  return {priorDate,balances};
}
function workoutBurpeeList(workoutDate) {
  const {priorDate,balances} = burpeeBalances(workoutDate);
  if (!priorDate) return '';
  return `<section class="workout-burpee-list" aria-labelledby="workout-burpee-heading">
    <h2 id="workout-burpee-heading" tabindex="-1">${safe(teamSettings().burpeeListName ?? defaultBurpeeListName)}</h2>
    <p>Through ${shortDate(priorDate)} · 50 per missed weigh-in</p>
    ${!coachUnlocked && balances.length ? '<button type="button" id="unlock-burpee-list">Unlock to clear burpees</button>' : ''}
    ${balances.length ? `<ul>${balances.map(({player,count})=>`<li><label>
      <input type="checkbox" data-clear-burpees="${player.id}" aria-label="Clear ${count} burpees for ${safe(player.name)}" ${coachUnlocked?'':'disabled'}>
      <span>${safe(player.name)} <strong class="burpee-count">${count}</strong></span></label></li>`).join('')}</ul>`
      : '<p>No outstanding burpees.</p>'}
    <p id="burpee-status" role="status"></p>
  </section>`;
}
function refreshWorkoutBurpeeList(message = '') {
  const list = screen.querySelector('.workout-burpee-list');
  if (!list) return;
  list.outerHTML = workoutBurpeeList(dailyDate);
  if (message) {
    screen.querySelector('#burpee-status').textContent = message;
    (screen.querySelector('[data-clear-burpees]') ?? screen.querySelector('#workout-burpee-heading')).focus({preventScroll:true});
  }
}
function workoutDisplay() {
  const blocks = state.dailyWorkouts[dailyDate];
  if (blocks && coachUnlocked && !state.burpeeTrackingStartDate) {
    const {priorDate} = burpeeBalances(dailyDate);
    if (priorDate) {
      state.burpeeTrackingStartDate = priorDate;
      if (!save()) delete state.burpeeTrackingStartDate;
    }
  }
  screen.innerHTML = `<div class="workout-display">
    <div class="line workout-display-heading">
      <div class="line">${teamLogo()}<div>
        <h1 tabindex="-1">Workout <small>${shortDate(dailyDate)}</small></h1>
        ${state.settings?`<p class="workout-team-name">${safe(teamSettings().name)}</p>`:''}
      </div></div>
      <button type="button" data-view="dailyLift">Back to Lift Programming</button>
    </div>
    ${blocks ? `<div class="workout-display-grid">${blocks.map((block,index)=>`<section class="workout-display-block">
      <div class="workout-display-block-heading"><h2>${safe(block.name.trim() || 'Block '+(index+1))}</h2>
        <p>${block.rounds} ${block.rounds===1?'round':'rounds'}</p></div>
      <ul>${block.items.map(item=>{
        const load = item.lift ? dailyPercents(item).map(percent=>percent+'%').join(' · ') : item.load.trim();
        return `<li><div class="workout-display-movement"><strong>${safe(item.name)}</strong><span>${safe(item.dose)}</span></div>
          ${load ? `<div class="workout-display-load">${safe(load)}</div>` : ''}</li>`;
      }).join('')}</ul>
    </section>`).join('')}</div>${workoutBurpeeList(dailyDate)}` : '<p>No workout has been posted for this date.</p>'}
  </div>`;
}
function dailyPercents(item) {
  return item.percentages.split(',').map(value=>Number(value.trim()));
}
function validDailyBlocks(blocks,names) {
  return Array.isArray(blocks) && blocks.length>0 && blocks.every(block=>block && typeof block.name==='string'
    && Number.isInteger(block.rounds) && block.rounds>=1 && block.rounds<=20
    && Array.isArray(block.items) && block.items.length>0 && block.items.every(item=>item && typeof item.id==='string' && /^[0-9a-f-]{36}$/.test(item.id)
      && ['name','dose','lift','percentages','load'].every(key=>typeof item[key]==='string')
      && item.name.trim() && item.dose.trim()
      && (!item.lift || (names.includes(item.lift) && /^\d{1,3}(?:\s*\/\s*\d{1,3})?$/.test(item.dose.trim())
        && [1,block.rounds].includes(dailyPercents(item).length)
        && dailyPercents(item).every(p=>p>=1 && p<=150)))));
}
function workoutPrescription(player,name,assignment,date=selectedWorkoutDate) {
  const index = lifts.indexOf(name);
  const saved = playerResultSession(name,assignment?.key,date)?.players.find(result=>result.playerId===player.id);
  if (saved) return saved.sets;
  const rounds = assignment ? Array.from({length:assignment.rounds},(_,i)=>{
    const percents = dailyPercents(assignment.item);
    return {percent:percents[i]??percents[0],reps:Number(assignment.item.dose.trim().split('/')[0])};
  }) : state.plans[name];
  return rounds.map(set=>prescribe(player.maxes[index],set.percent,set.reps,state.exercises[index]));
}
function hasWorkoutCheckIn(player) {
  return selectedWorkoutDate<=checkInDate() && state.attendance.some(record=>record.playerId===player.id && record.date===selectedWorkoutDate);
}
function resultPicker(player,name,assignment,coach=false) {
  const date = coach ? dailyDate : selectedWorkoutDate;
  const canLog = coach ? date<=checkInDate() : hasWorkoutCheckIn(player);
  const reason = date > checkInDate() ? 'Results open on '+shortDate(date)+(coach?'.':' after check-in.') : 'Check in for this date to log a result.';
  const index = lifts.indexOf(name);
  const saved = playerResultSession(name,assignment?.key,date)?.players.find(result=>result.playerId===player.id);
  return `<label class="outcome">Result<select data-player-result="${index}" ${coach?`data-coach-player="${player.id}"`: ''} ${assignment?`data-assignment="${assignment.key}"`:''} aria-label="${safe(name)} result" ${canLog?'':'disabled'}>
      <option value="" ${saved?'disabled':''}>Choose result</option>
      ${outcomes.map((outcome,i)=>`<option value="${i}" ${saved?.result===outcome?'selected':''}>${i===0?'Finished every set':outcome}</option>`).join('')}
    </select></label>${canLog?'':`<p class="muted">${reason}</p>`}`;
}
function programmedCards(blocks,player,coach=false) {
  const date = coach ? dailyDate : selectedWorkoutDate;
  return blocks.map((block,b)=>`<section>
      <h2>${safe(block.name||'Block '+(b+1))} · ${block.rounds} round${block.rounds===1?'':'s'}</h2>
      ${block.items.map(item=>`<article class="daily-player-item">
        <h3>${safe(item.name)}</h3><p>${safe(item.dose)}${!item.lift && item.load.trim()?' · '+safe(item.load):''}</p>
        ${item.lift ? `<div class="sets">${setTiles(workoutPrescription(player,item.lift,{item,rounds:block.rounds,key:item.id},date), 'Round', item.dose)}</div>${resultPicker(player,item.lift,{key:item.id},coach)}` : ''}
      </article>`).join('')}</section>`).join('');
}
let showProgramCards = false;
let programGroup = '';
let programAthlete = '';
function coachProgramCards() {
  const blocks = state.dailyWorkouts[dailyDate];
  if (!blocks || !showProgramCards) return '';
  const roster = activeRoster();
  const groups = [...new Set(roster.map(player=>player.rack))];
  if (!groups.includes(programGroup)) programGroup = '';
  const groupPlayers = roster.filter(player=>!programGroup || player.rack===programGroup);
  if (!groupPlayers.some(player=>String(player.id)===programAthlete)) programAthlete = '';
  const players = groupPlayers.filter(player=>!programAthlete || String(player.id)===programAthlete);
  return `<div id="program-cards">
  <h2>Workout cards · ${shortDate(dailyDate)}</h2>
  <div class="line controls">
    <label>Group<select id="program-group"><option value="">All groups</option>${groups.map(group=>`<option value="${safe(group)}" ${group===programGroup?'selected':''}>${safe(group)}</option>`).join('')}</select></label>
    <label>Athlete<select id="program-athlete"><option value="">All athletes</option>${groupPlayers.map(player=>`<option value="${player.id}" ${String(player.id)===programAthlete?'selected':''}>${strengthOption(player)}</option>`).join('')}</select></label>
    <button id="print-program-cards" ${players.length?'':'disabled'}>Print cards</button>
  </div>
  ${players.map(player=>`<article class="card program-athlete-card"><h2>${strengthBadge(player)}</h2>
    <p>Group ${safe(player.rack)}</p>${programmedCards(blocks,player,true)}</article>`).join('') || '<p>No athletes match these filters.</p>'}
  </div>`;
}
function playerWorkout() {
  const player = activeRoster().find(p=>p.id===selectedPlayerId);
  if (!player) { view = 'home'; render(); return; }
  const blocks = state.dailyWorkouts[selectedWorkoutDate];
  const available = activeLifts();
  const content = blocks ? programmedCards(blocks,player) :
    usesDatedWorkouts() ? '<p>No workout has been posted for this date.</p>' :
    `<div class="cards">${available.map(name=>`<article class="card"><h2>${safe(name)}</h2>
      <div class="sets">${setTiles(workoutPrescription(player,name))}</div>${resultPicker(player,name)}</article>`).join('')}</div>
    ${available.length ? '' : '<p>No active lifts.</p>'}`;
  screen.innerHTML = `<button data-view="home">Back to home</button>
    <h1>${strengthBadge(player)}</h1><p class="muted">Group ${safe(player.rack)}</p>
    ${playerTabs('playerWorkout')}${calendarMarkup(selectedWorkoutDate)}
    <h2>Your workout · ${shortDate(selectedWorkoutDate)}</h2>
    ${selectedWorkoutDate<=checkInDate() && !hasWorkoutCheckIn(player) && (blocks || !usesDatedWorkouts())
      ? '<button data-view="playerCheckIn">Check in for this date</button>' : ''}${content}`;
}
const reportViews = ['dailyLiftingReport','testingWeekComparison','workingMaxChanges','monthlyAttendance','testingWeightChange','helmetStickersReport','dailyBodyWeight'];
let reportPosition = '';
const reportPositionControl = () => positionGroupControl('report-position',reportPosition);
const reportPlayers = roster => playersInPositionGroup(reportPosition,roster);
const coachViews = new Set(['roster','masterRoster','settings','backup','reports',...reportViews,'attendance','leaderboard','liftingTiers','liftSettings','playerPortal','dailyLift']);
const coachPinRequired = true;
let coachUnlocked = !coachPinRequired;
let coachTimer;
let unlockWorkoutDisplay = false;
function lockCoach() {
  coachUnlocked = !coachPinRequired;
  clearTimeout(coachTimer);
  if (coachPinRequired && coachViews.has(view)) { view = 'home'; render(); }
  if (view==='workoutDisplay') refreshWorkoutBurpeeList();
}
function refreshCoachTimer() {
  if (!coachPinRequired || !coachUnlocked) return;
  clearTimeout(coachTimer);
  coachTimer = setTimeout(lockCoach,5*60*1000);
}
for (const event of ['pointerdown','keydown','input']) document.addEventListener(event,refreshCoachTimer);
async function hashCoachPasscode(passcode) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(passcode));
  return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function coachPin() {
  screen.innerHTML = `<button data-view="home">Back to home</button><h1>Unlock Coach</h1>
    <section><form id="coach-unlock"><label>Passcode<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" autocomplete="current-password" required></label>
    <p class="muted">Coach access locks on Home or after five minutes idle.</p>
    <button class="primary">Unlock Coach</button></form></section>`;
}
async function unlockCoach(form) {
  const passcode = new FormData(form).get('pin');
  if (!/^\d{4,8}$/.test(passcode)) {
    notice.textContent = 'Enter a passcode of 4 to 8 digits.'; return;
  }
  const button = form.querySelector('button');
  const currentState = state;
  button.disabled = true;
  try {
    const expectedHash = currentState.coachPinHash ?? await hashCoachPasscode('161616');
    const passcodeHash = await hashCoachPasscode(passcode);
    if (!form.isConnected || view!=='coachPin' || state!==currentState) return;
    if (expectedHash!==passcodeHash) { notice.textContent = 'Incorrect coach passcode.'; form.reset(); return; }
    if (currentState.coachPinHash==null) {
      currentState.coachPinHash = passcodeHash;
      save();
    }
    coachUnlocked = true;
    refreshCoachTimer();
    view = unlockWorkoutDisplay ? 'workoutDisplay' : 'dailyLift';
    unlockWorkoutDisplay = false;
    notice.textContent = '';
    render();
  } catch { notice.textContent = 'Could not verify the coach passcode on this browser.'; }
  finally { button.disabled = false; }
}
async function changeCoachPasscode(form) {
  const fields = new FormData(form);
  const currentPasscode = fields.get('currentPasscode');
  const newPasscode = fields.get('newPasscode');
  if (!/^\d{4,8}$/.test(currentPasscode) || !/^\d{4,8}$/.test(newPasscode)) {
    notice.textContent = 'Passcodes must contain 4 to 8 digits.';
    return;
  }
  if (newPasscode!==fields.get('confirmation')) {
    notice.textContent = 'The new passcodes do not match.';
    return;
  }
  const button = form.querySelector('button');
  const currentState = state;
  button.disabled = true;
  try {
    const expectedHash = currentState.coachPinHash ?? await hashCoachPasscode('161616');
    const currentHash = await hashCoachPasscode(currentPasscode);
    if (!form.isConnected || view!=='settings' || !coachUnlocked || state!==currentState) return;
    if (expectedHash!==currentHash) {
      notice.textContent = 'Incorrect current passcode.';
      form.reset();
      return;
    }
    const newHash = await hashCoachPasscode(newPasscode);
    if (!form.isConnected || view!=='settings' || !coachUnlocked || state!==currentState) return;
    currentState.coachPinHash = newHash;
    if (save('Coach passcode updated.')) form.reset();
  } catch { notice.textContent = 'Could not update the coach passcode on this browser.'; }
  finally { button.disabled = false; }
}
function reports() {
  screen.innerHTML = '<h1>Reports</h1><section class="line"><button type="button" data-view="dailyLiftingReport">Daily Lifting Report</button><button type="button" data-view="testingWeekComparison">Testing Week Comparison</button><button type="button" data-view="workingMaxChanges">Working Max Changes</button><button type="button" data-view="monthlyAttendance">Monthly Attendance</button><button type="button" data-view="testingWeightChange">Testing Day Weight Change</button><button type="button" data-view="dailyBodyWeight">Daily Body Weight</button><button type="button" data-view="helmetStickersReport">Helmet Stickers</button></section>';
}
let bodyWeightPlayerId = null;
const weightDayMs = 86400000;
const dateFromDay = day => new Date(day*weightDayMs).toISOString().slice(0,10);
function recordedBodyWeights({excludeCleared = false} = {}) {
  const byPlayer = new Map();
  for (const {playerId,date,weight,bodyWeightCleared} of state.attendance) {
    if (excludeCleared && bodyWeightCleared) continue;
    if (!validTestDate(date) || !Number.isFinite(weight) || weight<=0) continue;
    if (!byPlayer.has(playerId)) byPlayer.set(playerId,new Map());
    byPlayer.get(playerId).set(date,weight);
  }
  return byPlayer;
}
function bodyWeightSeries(playerId) {
  const weights = recordedBodyWeights({excludeCleared:true}).get(playerId) ?? new Map();
  const points = [...weights].sort(([a],[b])=>a.localeCompare(b))
    .map(([date,weight])=>({date,weight,day:Date.parse(date)/weightDayMs}));
  let first = 0, sum = 0;
  const weeks = new Map();
  for (const [index,point] of points.entries()) {
    sum += point.weight;
    while (points[first].day<point.day-6) sum -= points[first++].weight;
    point.average = sum/(index-first+1);
    const weekday = new Date(point.day*weightDayMs).getUTCDay();
    const monday = point.day-(weekday+6)%7;
    const week = weeks.get(monday) ?? {sum:0,count:0};
    week.sum += point.weight;
    week.count++;
    weeks.set(monday,week);
  }
  return {points,weeks};
}
function fourWeekWeightChange(weights, dates) {
  const latest = dates.findLast(date=>weights.has(date));
  if (!latest) return '<td class="muted">—</td>';
  const targetDay = Date.parse(latest)/weightDayMs-28;
  const target = dateFromDay(targetDay);
  const earliest = dateFromDay(targetDay-7);
  const baseline = [...weights.keys()].filter(date=>date>=earliest && date<=target).sort().at(-1);
  if (!baseline) return '<td class="muted">—</td>';
  const delta = Number((weights.get(latest)-weights.get(baseline)).toFixed(1));
  const color = delta>0?'report-finished':delta<0?'report-failed-early':'report-failed-last';
  const label = delta>0?`+${delta} lb`:delta<0?`${delta} lb`:'0 lb Neutral';
  return `<td class="${color}" title="${shortDate(baseline)} to ${shortDate(latest)}">${label}</td>`;
}
function bodyWeightTeamGrid(players, weightsByPlayer) {
  if (!players.length) return `<p>${reportPosition?'No players match this position group.':'No active players on the roster.'}</p>`;
  const teamDates = [...new Set(activeRoster().flatMap(({id})=>[...(weightsByPlayer.get(id)?.keys() ?? [])]))].sort();
  const latest = teamDates.at(-1);
  const start = latest ? dateFromDay(Date.parse(latest)/weightDayMs-28) : '';
  const dates = teamDates.filter(date=>date>=start);
  return `<p class="muted">${latest
    ? `Weigh-ins in pounds · ${shortDate(start)}–${shortDate(latest)}. Four-week change uses the player’s latest weight and their last weigh-in on or within seven days before the date 28 days earlier.`
    : 'No team weigh-ins recorded yet.'}</p>
    <div class="table report-scroll body-weight-grid" tabindex="0" role="region" aria-label="Four weeks of player weigh-ins">
      <table><thead><tr><th scope="col" class="report-player">Player</th>
        ${dates.map(date=>`<th scope="col"><time datetime="${date}">${shortDate(date)}</time></th>`).join('')}
        <th scope="col">4 wk weight gain</th></tr></thead>
        <tbody>${players.map(player=>{
          const weights = weightsByPlayer.get(player.id) ?? new Map();
          return `<tr><th scope="row"><button type="button" data-body-weight-player="${player.id}">${safe(player.name)}</button></th>
            ${dates.map(date=>`<td>${weights.get(date) ?? '—'}</td>`).join('')}${fourWeekWeightChange(weights,dates)}</tr>`;
        }).join('')}</tbody>
      </table>
    </div>`;
}
function dailyBodyWeight() {
  const players = reportPlayers().sort((a,b)=>rosterCollator.compare(lastName(a.name),lastName(b.name)) ||
    rosterCollator.compare(a.name,b.name) || a.id-b.id);
  const player = players.find(player=>player.id===bodyWeightPlayerId);
  const heading = '<h1 id="body-weight-heading" tabindex="-1">Daily Body Weight</h1>';
  if (!player) {
    const weightsByPlayer = recordedBodyWeights({excludeCleared:true});
    screen.innerHTML = `<button type="button" data-view="reports">Back to Reports</button>${heading}
      <section><div class="line">${reportPositionControl()}
        <button type="button" class="remove-player" id="clear-all-body-weight-history" aria-expanded="false"
          aria-controls="clear-weigh-ins-confirmation" ${weightsByPlayer.size?'':'disabled'}>Clear all weigh-in history</button>
      </div>
      <div id="clear-weigh-ins-confirmation" class="daily-player-item" hidden>
        <p>Are you sure you want to clear the weigh-in history for every player, including players outside the selected position group? Workout attendance and Burpee Counter records will be kept.</p>
        <div class="line"><button type="button" class="primary" id="confirm-clear-all-weigh-ins">Confirm clear all</button>
          <button type="button" id="cancel-clear-all-weigh-ins">Cancel</button></div>
      </div>${bodyWeightTeamGrid(players,weightsByPlayer)}</section>`;
    return;
  }
  const {points,weeks} = bodyWeightSeries(player.id);
  const weeklyRows = [...weeks].reverse().map(([monday,week])=>{
    const average = week.sum/week.count;
    const previous = weeks.get(monday-7);
    const change = previous ? Number((average-previous.sum/previous.count).toFixed(1)) : null;
    const color = change>0?'report-finished':change<0?'report-failed-early':'report-failed-last';
    return `<tr><th scope="row">${shortDate(dateFromDay(monday))} – ${shortDate(dateFromDay(monday+6))}</th>
      <td>${week.count}</td><td>${average.toFixed(1)}</td>
      <td class="${color}">${change===null?'—':(change>0?'+':'')+change.toFixed(1)}</td></tr>`;
  }).join('');
  screen.innerHTML = `<button type="button" data-body-weight-player="">Back to player list</button>${heading}
    <section><div class="line">${reportPositionControl()}
      ${points.length ? '<button type="button" class="remove-player" id="clear-body-weight-history">Clear weigh-in history</button>' : ''}</div>
      <h2>${safe(player.name)}</h2>
      ${points.length ? `<div class="line weight-chart-key"><span>Weigh-ins</span><span>7-day rolling average</span></div>
        <canvas id="body-weight-chart" role="img" aria-label="Workout check-in weights and 7-day rolling averages. Exact values are in the Weigh-in history below."></canvas>
        <p class="muted">The rolling average uses weigh-ins from the day shown and the six days before it.</p>
        <h3>Weekly averages</h3>
        <p class="muted">Weeks run Monday through Sunday. A change is shown when both consecutive weeks have weigh-ins.</p>
        <div class="table weight-history"><table><thead><tr><th scope="col">Week</th><th scope="col">Weigh-ins</th>
          <th scope="col">Average (lb)</th><th scope="col">Change (lb)</th></tr></thead><tbody>${weeklyRows}</tbody></table></div>
        <details class="weight-detail"><summary>Weigh-in history</summary>
          <div class="table weight-history"><table><thead><tr><th scope="col">Date</th><th scope="col">Weight (lb)</th>
            <th scope="col">7-day avg. (lb)</th></tr></thead><tbody>
            ${[...points].reverse().map(({date,weight,average})=>`<tr><th scope="row">${shortDate(date)}</th>
              <td>${weight}</td><td>${average.toFixed(1)}</td></tr>`).join('')}
          </tbody></table></div>
        </details>` : '<p>No weigh-ins to show for this player.</p>'}
    </section>`;
  if (points.length) drawBodyWeightChart(document.querySelector('#body-weight-chart'),points);
}
function drawBodyWeightChart(canvas,points) {
  const {width,height} = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const density = window.devicePixelRatio || 1;
  canvas.width = Math.round(width*density);
  canvas.height = Math.round(height*density);
  const ctx = canvas.getContext('2d');
  ctx.scale(density,density);
  const left = 54, right = width-12, top = 24, bottom = height-32;
  const low = points.reduce((min,p)=>Math.min(min,p.weight),Infinity);
  const high = points.reduce((max,p)=>Math.max(max,p.weight),-Infinity);
  const padding = Math.max(2,(high-low)*.12);
  const min = Math.max(0,Math.floor(low-padding)), max = Math.ceil(high+padding);
  const first = points[0].day, last = points.at(-1).day;
  const x = day => first===last ? (left+right)/2 : left+(day-first)/(last-first)*(right-left);
  const y = value => bottom-(value-min)/(max-min)*(bottom-top);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#5c4f54';
  ctx.strokeStyle = '#e1d7db';
  ctx.fillText('lb',8,14);
  ctx.textAlign = 'right';
  for (let step=0;step<=4;step++) {
    const value = min+(max-min)*step/4;
    const lineY = y(value);
    ctx.fillText(String(Number(value.toFixed(1))),left-7,lineY+4);
    ctx.beginPath();
    ctx.moveTo(left,lineY);
    ctx.lineTo(right,lineY);
    ctx.stroke();
  }
  const labelCount = width<400 ? 2 : 4;
  const labelDays = new Set(Array.from({length:labelCount},(_,i)=>Math.round(first+(last-first)*i/(labelCount-1))));
  for (const day of labelDays) {
    ctx.textAlign = first===last?'center':day===first?'left':day===last?'right':'center';
    ctx.fillText(shortDate(dateFromDay(day)),x(day),height-11);
  }
  for (const [key,color,dash] of [['weight','#9e1427',[]],['average','#245b80',[6,4]]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash(dash);
    ctx.beginPath();
    for (const [index,point] of points.entries()) {
      if (index===0) ctx.moveTo(x(point.day),y(point[key]));
      else ctx.lineTo(x(point.day),y(point[key]));
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#9e1427';
  for (const point of points) {
    ctx.beginPath();
    ctx.arc(x(point.day),y(point.weight),3.5,0,2*Math.PI);
    ctx.fill();
  }
}
window.addEventListener('resize',()=>{
  const canvas = document.querySelector('#body-weight-chart');
  if (canvas) drawBodyWeightChart(canvas,bodyWeightSeries(bodyWeightPlayerId).points);
});
function helmetStickersReport() {
  screen.innerHTML = `<button type="button" data-view="reports">Back to Reports</button><h1>Helmet Stickers</h1>
    <section>${reportPositionControl()}${helmetStickerStandings(reportPlayers())}</section>`;
}
function helmetStickerStandings(roster = activeRoster()) {
  const players = roster.map(player=>({player,total:player.helmetStickers?.length ?? 0})).sort((a,b)=>
    b.total-a.total || rosterCollator.compare(lastName(a.player.name),lastName(b.player.name)) ||
    rosterCollator.compare(a.player.name,b.player.name) || a.player.id-b.player.id);
  return players.length ? `<div class="table report-scroll" tabindex="0" role="region" aria-label="Helmet sticker totals"><table class="sticker-report">
      <thead><tr><th scope="col">Total</th><th scope="col" class="report-player">Player</th><th scope="col">Helmet stickers</th></tr></thead>
      <tbody>${players.map(({player,total})=>`<tr>
        <td class="sticker-report-total">${total}</td>
        <th scope="row">${strengthBadge(player)}</th>
        <td><div class="line helmet-stickers" aria-hidden="true">${'<span class="helmet-sticker">★</span>'.repeat(total)}</div></td>
      </tr>`).join('')}</tbody>
    </table></div>` : '<p>No active players match these filters.</p>';
}
let weightStartDate = '';
let weightEndDate = '';
function testingWeightChange() {
  const dates = rosterTestingDates();
  if (!dates.includes(weightStartDate)) weightStartDate = dates.at(-2) ?? '';
  if (!dates.includes(weightEndDate)) weightEndDate = dates.at(-1) ?? '';
  screen.innerHTML = `<button type="button" data-view="reports">Back to Reports</button><h1>Testing Day Weight Change</h1>
    <section>${reportPositionControl()}<p class="muted">Enter test-day weights in Off-Season Roster. If a weight is blank, the report uses that player’s check-in weight from the same day.</p>
      ${dates.length>=2 ? `<div class="line">
        <label>Start testing date<select id="weight-start-date">${dateOptions(dates,weightStartDate)}</select></label>
        <label>End testing date<select id="weight-end-date">${dateOptions(dates,weightEndDate)}</select></label>
      </div><div id="weight-change-table">${testingWeightChangeTable()}</div>` : '<p>Add records for at least two testing dates to compare weights.</p>'}
    </section>`;
}
function testingWeightChangeTable() {
  if (weightStartDate>=weightEndDate) return '<p>Choose an end testing date after the start date.</p>';
  const players = reportPlayers();
  if (!players.length && reportPosition) return '<p>No players match this position group.</p>';
  const startCheckIns = new Map(), endCheckIns = new Map();
  for (const entry of state.attendance) {
    if (entry.date===weightStartDate) startCheckIns.set(entry.playerId,entry.weight);
    if (entry.date===weightEndDate) endCheckIns.set(entry.playerId,entry.weight);
  }
  return `<div class="table test-table report-scroll" tabindex="0" role="region" aria-label="Testing day weight changes"><table><thead><tr><th scope="col" class="report-player">Player</th>
    <th scope="col">${shortDate(weightStartDate)} (lb)</th><th scope="col">${shortDate(weightEndDate)} (lb)</th><th scope="col">Weight change (lb)</th>
    </tr></thead><tbody>${players.map(player=>{
      const start = state.testingWeights[weightStartDate]?.[player.id] ?? startCheckIns.get(player.id);
      const end = state.testingWeights[weightEndDate]?.[player.id] ?? endCheckIns.get(player.id);
      const delta = start==null || end==null ? null : Number((end-start).toFixed(8));
      const color = delta>0 ? 'report-finished' : delta<0 ? 'report-failed-early' : delta===0 ? 'report-failed-last' : 'muted';
      return `<tr><th scope="row">${strengthBadge(player)}</th><td>${start??'—'}</td><td>${end??'—'}</td>
        <td class="${color}">${delta===null?'—':delta>0?'+'+delta:delta}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}
let attendanceMonth = '';
function monthlyAttendance() {
  const today = checkInDate();
  const currentMonth = today.slice(0,7);
  const workoutDates = [...reportWorkoutDates()].sort();
  const months = [...new Set([currentMonth,...workoutDates.map(date=>date.slice(0,7))])].sort().reverse();
  if (!months.includes(attendanceMonth)) attendanceMonth = currentMonth;
  const dates = workoutDates.filter(date=>date.startsWith(attendanceMonth+'-'));
  const heldDates = new Set(dates.filter(date=>date<=today));
  const attendedByPlayer = new Map();
  function markAttended(playerId,date) {
    if (playerId==null) return;
    if (!attendedByPlayer.has(playerId)) attendedByPlayer.set(playerId,new Set());
    attendedByPlayer.get(playerId).add(date);
  }
  for (const entry of state.attendance) {
    if (heldDates.has(entry.date)) markAttended(entry.playerId,entry.date);
  }
  for (const session of state.history) {
    const date = workoutResultDate(session);
    if (!heldDates.has(date)) continue;
    for (const result of session.players) {
      if (outcomes.includes(result.result)) markAttended(recordPlayer(result)?.id,date);
    }
  }
  const players = reportPlayers(state.roster.filter(player=>!player.archived || attendedByPlayer.has(player.id)));
  const monthLabel = new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
  screen.innerHTML = `<button type="button" data-view="reports">Back to Reports</button><h1>Monthly Attendance</h1>
    <section><div class="line">
      <label>Month<select id="attendance-month">${months.map(month=>`<option value="${month}" ${month===attendanceMonth?'selected':''}>${monthLabel.format(new Date(month+'-01T00:00:00Z'))}</option>`).join('')}</select></label>
      ${reportPositionControl()}</div>
      <p><strong>${dates.length}</strong> workout days this month${heldDates.size<dates.length?` · <strong>${heldDates.size}</strong> through today`:''}</p>
      ${dates.length ? `<details><summary>View workout dates</summary><p>${dates.map(shortDate).join(', ')}</p></details>` : ''}
      <p class="muted">A check-in or saved workout feedback counts as one visit per workout day.</p>
      ${players.length ? `<div class="table test-table report-scroll" tabindex="0" role="region" aria-label="Monthly attendance totals"><table><thead><tr><th scope="col" class="report-player">Player</th><th scope="col">Lifts attended</th></tr></thead>
        <tbody>${players.map(player=>`<tr><th scope="row">${strengthBadge(player)}${player.archived?' <small>(archived)</small>':''}</th>
          <td>${attendedByPlayer.get(player.id)?.size ?? 0} / ${heldDates.size}</td></tr>`).join('')}</tbody></table></div>` : '<p>No players to show for this month.</p>'}
    </section>`;
}
function testingWeekComparison() {
  screen.innerHTML = `<button type="button" data-view="reports">Back to Reports</button><h1>Testing Week Comparison</h1>
    ${reportPositionControl()}${testingComparison()}`;
}
function dailyLiftingReport() {
  const blocks = state.dailyWorkouts[reportDate];
  const displayed = new Set(blocks?.flatMap(block=>block.items.filter(item=>item.lift)
    .map(item=>playerResultSession(item.lift,item.id,reportDate))));
  const matchingIds = reportPosition ? new Set(reportPlayers(state.roster).map(player=>player.id)) : null;
  const otherSessions = state.history.filter(session=>workoutResultDate(session)===reportDate && !displayed.has(session))
    .map(session=>({...session,players:matchingIds
      ? session.players.filter(result=>matchingIds.has(recordPlayer(result)?.id)) : session.players}))
    .filter(session=>!matchingIds || session.players.length);
  screen.innerHTML = `<button type="button" data-view="reports">Back to Reports</button><h1>Daily Lifting Report</h1>
    ${reportPositionControl()}
    ${calendarMarkup(reportDate,{reportDates:reportWorkoutDates(),monthDate:reportCalendarDate()})}
    ${blocks ? dailyLiftingTable(blocks) : reportDate ? `<h2>Workout · ${shortDate(reportDate)}</h2>` : '<p>Choose a highlighted workout date.</p>'}
    ${otherSessions.length ? `<section><h2>${reportDate ? 'Additional workout results' : 'Results without a workout date'}</h2>
      ${otherSessions.reverse().map(session=>`<article class="card"><h3>${safe(session.lift)}</h3>
        ${session.players.map(result=>resultRow(result,session.lift,session.deletedLift)).join('')}
      </article>`).join('')}</section>` : ''}`;
}
function resultFeedback(result) {
  const statuses = ['report-finished','report-failed-last','report-failed-early'];
  return `<span class="${statuses[outcomes.indexOf(result)] ?? 'muted'}">${safe(result || 'No feedback')}</span>`;
}
function dailyLiftingTable(blocks) {
  const participating = new Set(state.attendance.filter(entry=>entry.date===reportDate).map(entry=>entry.playerId));
  const columns = blocks.flatMap(block=>block.items.filter(item=>item.lift).map(item=>{
    const results = new Map();
    const session = playerResultSession(item.lift,item.id,reportDate);
    for (const result of session?.players ?? []) {
      const player = rosterPlayerForResult(result);
      if (!player) continue;
      participating.add(player.id);
      results.set(player.id,result);
    }
    return {item,results,liftIndex:lifts.indexOf(item.lift)};
  }));
  if (!columns.length) return '<p>This workout has no lifts that collect feedback.</p>';
  const players = reportPlayers(state.roster).filter(player=>participating.has(player.id));
  return `<section><h2>Workout · ${shortDate(reportDate)}</h2>
    <div class="table report-scroll" tabindex="0" role="region" aria-label="Daily lifting results"><table class="daily-lifting-table">
      <thead><tr><th scope="col" class="report-player">Player</th>${columns.map(({item})=>`<th scope="col">${safe(item.name)}</th>`).join('')}</tr></thead>
      <tbody>${players.map(player=>`<tr><th scope="row">${strengthBadge(player)}</th>
        ${columns.map(({results,liftIndex})=>{
          const result = results.get(player.id);
          const editor = liftIndex>=0 && !player.archived && !state.exercises[liftIndex].archived
            ? workingMaxEditor(player,liftIndex) : '';
          return `<td><div class="line daily-lifting-cell">${resultFeedback(result?.result)}${editor}</div>
            ${result?.sets.length ? `<details><summary>Logged sets</summary><small>${resultSets(result)}</small></details>` : ''}</td>`;
        }).join('')}</tr>`).join('')}</tbody>
    </table></div>
    ${players.length ? '' : `<p>${reportPosition?'No check-ins or feedback for this position group.':'No players have checked in or submitted feedback for this workout.'}</p>`}
  </section>`;
}
let maxChangePlayer = '';
let maxChangeLift = '';
function workingMaxChanges() {
  const matchingIds = reportPosition ? new Set(reportPlayers(state.roster).map(player=>player.id)) : null;
  const entries = state.tests.map(change=>{
    const player = recordPlayer(change);
    const name = player?.name ?? change.name;
    const id = player?.id ?? change.playerId;
    return {change,name,id,playerKey:id==null ? `name:${name}` : `id:${id}`};
  }).filter(({id})=>!matchingIds || matchingIds.has(id));
  const playerOptions = [...new Map(entries.map(({playerKey,name})=>[playerKey,name]))]
    .sort((a,b)=>rosterCollator.compare(a[1],b[1]));
  const liftOptions = [...new Set(state.tests.map(change=>change.lift))].sort(rosterCollator.compare);
  if (!playerOptions.some(([key])=>key===maxChangePlayer)) maxChangePlayer = '';
  if (!liftOptions.includes(maxChangeLift)) maxChangeLift = '';
  const rows = entries.filter(({change,playerKey})=>
    (!maxChangePlayer || maxChangePlayer===playerKey) && (!maxChangeLift || maxChangeLift===change.lift))
    .reverse().map(({change,name})=>`<tr><td>${safe(new Date(change.date).toLocaleDateString())}</td>
      <th scope="row">${recordBadge({...change,name})}</th><td>${safe(change.lift)}</td>
      <td>${change.from??'—'}</td><td>${change.to??'—'}</td></tr>`).join('');
  screen.innerHTML = `<button type="button" data-view="reports">Back to Reports</button><h1>Working Max Changes</h1>
    <section><div class="line">
      ${reportPositionControl()}
      <label>Player<select id="max-change-player"><option value="">All players</option>${playerOptions.map(([id,name])=>
        `<option value="${safe(id)}" ${maxChangePlayer===id?'selected':''}>${safe(name)}</option>`).join('')}</select></label>
      <label>Lift<select id="max-change-lift"><option value="">All lifts</option>${liftOptions.map(lift=>
        `<option value="${safe(lift)}" ${maxChangeLift===lift?'selected':''}>${safe(lift)}</option>`).join('')}</select></label>
    </div>
    ${rows ? `<div class="table test-table report-scroll" tabindex="0" role="region" aria-label="Working max changes"><table><thead><tr><th scope="col">Date</th><th scope="col" class="report-player">Player</th>
      <th scope="col">Lift</th><th scope="col">Previous max (lb)</th><th scope="col">New max (lb)</th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : `<p>${entries.length || reportPosition ? 'No changes match these filters.' : 'No max changes logged yet.'}</p>`}</section>`;
}
function render() {
  if (coachPinRequired && coachViews.has(view) && !coachUnlocked) view = 'coachPin';
  if ((view==='homeLeaderboard' || view==='playerLeaderboard') && !playerVisibility('leaderboards')) view = 'home';
  if (view==='playerPerformanceCard' && !playerVisibility('performanceCard')) view = 'playerCheckIn';
  refreshTeamBrand();
  if (view!=='roster') editingRoster = false;
  if (view!=='masterRoster') masterEditId = null;
  if (view!=='attendance') attendanceSetupOpen = false;
  if (view!=='dailyBodyWeight') bodyWeightPlayerId = null;
  document.querySelector('nav').hidden = ['home','playerCheckIn','playerWorkout','playerLeaderboard','playerPerformanceCard','homeLeaderboard','homeLiftingTiers','coachPin','workoutDisplay'].includes(view);
  const currentTab = reportViews.includes(view) ? 'reports' : view==='backup' ? 'settings' : view;
  document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-current', String(b.dataset.view===currentTab)));
  ({home,coachPin,dailyLift,workoutDisplay,playerCheckIn,playerWorkout,playerPerformanceCard,attendance,roster,masterRoster,settings,backup,reports,dailyLiftingReport,testingWeekComparison,workingMaxChanges,monthlyAttendance,testingWeightChange,helmetStickersReport,dailyBodyWeight,liftSettings,playerPortal,leaderboard,liftingTiers,homeLiftingTiers:liftingTiers,homeLeaderboard:leaderboard,playerLeaderboard:leaderboard}[view])();
}
function refreshRosterTiers() {
  const date = latestStrengthTestDate();
  const indices = strengthLiftIndices();
  for (const player of activeRoster()) {
    const label = document.querySelector(`[data-roster-tier="${player.id}"]`);
    if (label) label.innerHTML = strengthBadge(player,date,indices);
  }
}
function refreshTesting() {
    const dates = rosterTestingDates();
    const canDelete = dates.includes(testDate);
    document.querySelector('#delete-testing-day').disabled = !canDelete;
    if (!canDelete) document.querySelector('#testing-delete-confirmation').hidden = true;
    document.querySelector('#saved-testing-date').innerHTML = '<option value="">Choose a date</option>' + dateOptions(dates,testDate);
}
function validMax(value) { return value === null || (Number.isFinite(value) && value > 0 && value <= 1500); }
document.addEventListener('input', e => {
  const input = e.target;
  if (input.dataset.dailyBlock !== undefined) {
    const block = dailyDraft[Number(input.dataset.dailyBlock)];
    const target = input.dataset.item===undefined ? block : block.items[Number(input.dataset.item)];
    const field = input.dataset.fieldName;
    target[field] = field==='rounds' ? Number(input.value) : input.value;
  }
  if (input.id === 'new-player-name') {
    document.querySelector('#new-player-details').hidden = !input.value.trim();
  }

});
document.addEventListener('change', async e => {
  const input = e.target;
  if (view==='workoutDisplay' && input.dataset.clearBurpees!==undefined && input.checked) {
    input.checked = false;
    if (!coachUnlocked) return;
    const {priorDate,balances} = burpeeBalances(dailyDate);
    const balance = balances.find(({player})=>player.id===Number(input.dataset.clearBurpees));
    if (!balance) return;
    const {player,count} = balance;
    const previous = player.burpeesClearedThrough;
    player.burpeesClearedThrough = priorDate;
    if (!save()) {
      if (previous) player.burpeesClearedThrough = previous;
      else delete player.burpeesClearedThrough;
      screen.querySelector('#burpee-status').textContent = 'Could not save the clearance on this device.';
      return;
    }
    refreshWorkoutBurpeeList(`Cleared ${count} burpees for ${player.name}.`);
    return;
  }
  if (input.id==='team-logo-upload' && view==='settings' && coachUnlocked) {
    await uploadTeamLogo(input);
    return;
  }
  if (view==='roster' && coachUnlocked && ['heightFeet','heightInches','heightEighths'].includes(input.name)) {
    const picker = input.closest('[data-height-picker]');
    const player = activeRoster().find(player=>String(player.id)===picker?.dataset.heightPicker);
    if (!player) return;
    const height = readHeight(picker);
    if (height==null && input.name!=='heightFeet') return;
    if (height==null) {
      picker.querySelector('[name="heightInches"]').value = '0';
      picker.querySelector('[name="heightEighths"]').value = '0';
    }
    if ((player.height??null)!==height) {
      player.height = height;
      save('Player height updated.');
    }
    return;
  }
  if (view==='roster' && input.form?.dataset.dumbbellEstimates && input.name==='replaceExisting') {
    const rule = dumbbellEstimateRules.find(rule=>rule.id===input.form.dataset.dumbbellEstimates);
    const estimates = rule && dumbbellEstimates(rule,input.checked);
    if (!estimates) return;
    input.form.querySelector('[data-estimate-preview]').innerHTML = dumbbellEstimatePreview(rule,estimates);
    input.form.querySelector('button').disabled = !estimates.rows.length;
    return;
  }
  if (input.dataset.fieldName==='lift') {
    dailyDraft[Number(input.dataset.dailyBlock)].items[Number(input.dataset.item)].lift = input.value;
    render(); return;
  }
  if (input.id === 'leaderboard-category') { leaderboardCategory = Number(input.value); render(); document.querySelector('#leaderboard-category')?.focus(); return; }
  if (input.id === 'leaderboard-position') {
    leaderboardPosition = positionGroups.includes(input.value) ? input.value : '';
    render();
    document.querySelector('#leaderboard-position')?.focus();
    return;
  }
  if (input.id==='report-position' && reportViews.includes(view) && coachUnlocked) {
    reportPosition = positionGroups.includes(input.value) ? input.value : '';
    if (view==='dailyBodyWeight' && !reportPlayers().some(player=>player.id===bodyWeightPlayerId)) bodyWeightPlayerId = null;
    render();
    document.querySelector('#report-position')?.focus();
    return;
  }
  if (input.name==='equipment' && input.form?.matches('[data-lift-form]')) input.form.querySelector('[data-dumbbell-step]').hidden = input.value!=='dumbbell';
  if (view==='dailyLift' && coachUnlocked && (input.id==='program-group' || input.id==='program-athlete')) {
    if (input.id==='program-group') { programGroup = input.value; programAthlete = ''; }
    else programAthlete = input.value;
    render();
    document.getElementById(input.id)?.focus();
    return;
  }
  if (input.dataset.playerResult !== undefined && input.value !== '') {
    const index = Number(input.dataset.playerResult);
    const name = lifts[index];
    const coach = input.dataset.coachPlayer !== undefined;
    if (coach ? view!=='dailyLift' || !coachUnlocked : view!=='playerWorkout') return;
    const date = coach ? dailyDate : selectedWorkoutDate;
    const playerId = coach ? Number(input.dataset.coachPlayer) : selectedPlayerId;
    const player = activeRoster().find(p=>p.id===playerId);
    const result = outcomes[Number(input.value)];
    const assignmentKey = input.dataset.assignment;
    let assignment;
    if (assignmentKey !== undefined) {
      const block = state.dailyWorkouts[date]?.find(block=>block.items.some(item=>item.id===assignmentKey));
      const item = block?.items.find(item=>item.id===assignmentKey);
      if (!item || item.lift!==name) return;
      assignment = {item,rounds:block.rounds,key:assignmentKey};
    }
    if (!player || !result || !lifts.includes(name) || !validTestDate(date) || (coach ? date>checkInDate() : !hasWorkoutCheckIn(player))) return;
    let session = playerResultSession(name,assignmentKey,date);
    if (!session) {
      session = {lift:name,date:new Date().toISOString(),workoutDate:date,assignmentKey,players:[]};
      state.history.push(session);
    }
    const existing = session.players.find(entry=>entry.playerId===player.id);
    if (existing) existing.result = result;
    else {
      const max = player.maxes[index];
      const sets = workoutPrescription(player,name,assignment,date);
      session.players.push({playerId:player.id,name:player.name,rack:player.rack,max,sets,result});
    }
    save(`${name} result saved.`);
    input.querySelector('option[value=""]').disabled = true;
    return;
  }
  if (input.id === 'testing-date' || input.id === 'saved-testing-date') {
    testDate = validTestDate(input.value) ? input.value : '';
    render();
    return;
  }
  if (input.id === 'test-baseline' || input.id === 'test-comparison') {
    if (input.id === 'test-baseline') baselineDate = input.value;
    else comparisonDate = input.value;
    document.querySelector('#test-comparison-table').innerHTML = comparisonTable();
    return;
  }
  const {comparisonLift,comparisonTest} = input.dataset;
  if (view==='testingWeekComparison' && (comparisonLift!==undefined || comparisonTest!==undefined)) {
    const metric = comparisonLift!==undefined ? state.exercises[Number(comparisonLift)] : performanceTests[Number(comparisonTest)];
    if (!metric) return;
    comparisonMetricOverrides.set(metric,input.checked);
    document.querySelector('#test-comparison-table').innerHTML = comparisonTable();
    return;
  }
  if (view==='workingMaxChanges' && ['max-change-player','max-change-lift'].includes(input.id)) {
    if (input.id==='max-change-player') maxChangePlayer = input.value;
    else maxChangeLift = input.value;
    render();
    document.getElementById(input.id)?.focus();
    return;
  }
  if (view==='monthlyAttendance' && input.id==='attendance-month') {
    attendanceMonth = input.value;
    render();
    document.querySelector('#attendance-month')?.focus();
    return;
  }
  if (view==='testingWeightChange' && ['weight-start-date','weight-end-date'].includes(input.id)) {
    if (!rosterTestingDates().includes(input.value)) return;
    if (input.id==='weight-start-date') weightStartDate = input.value;
    else weightEndDate = input.value;
    document.querySelector('#weight-change-table').innerHTML = testingWeightChangeTable();
    return;
  }
  if (view==='roster' && coachUnlocked && input.dataset.testingWeight!==undefined) {
    const playerId = Number(input.dataset.testingWeight);
    const previous = state.testingWeights[testDate]?.[playerId] ?? null;
    const value = input.value==='' ? null : input.valueAsNumber;
    if (!validTestDate(testDate) || !input.validity.valid || !validMax(value) || !activeRoster().some(player=>player.id===playerId)) {
      input.value = previous ?? '';
      return;
    }
    if (value===previous) return;
    const weights = state.testingWeights[testDate] ??= {};
    if (value===null) delete weights[playerId];
    else weights[playerId] = value;
    if (!Object.keys(weights).length) delete state.testingWeights[testDate];
    refreshTesting();
    save('Test-day weight saved.');
    return;
  }
  if (input.dataset.bio || input.dataset.performance) {
    const player = state.roster.find(p=>String(p.id)===input.dataset.athleteId);
    const metric = input.dataset.performance;
    const value = input.value === '' ? null : input.valueAsNumber;
    if (!player) return;
    if (!input.validity.valid || !validMax(value)) {
      input.value = (metric ? performanceResult(testDate,player.id,metric) : player[input.dataset.bio]) ?? '';
      return;
    }
    if (metric) {
      if (!testDate || value === performanceResult(testDate,player.id,metric)) return;
      if (!testingDates().includes(testDate) && testingDates().length < 2) {
        baselineDate = null;
        comparisonDate = '';
      }
      const week = state.performance[testDate] ??= {};
      const results = week[player.id] ??= {};
      if (value === null) delete results[metric];
      else results[metric] = value;
      if (!Object.keys(results).length) delete week[player.id];
      if (!Object.keys(week).length) delete state.performance[testDate];
      refreshTesting();
      save('Test result saved.');
    } else {
      player[input.dataset.bio] = value;
      if (input.dataset.bio==='weight') refreshRosterTiers();
      save('Player bio updated.');
    }
    return;
  }
  if ('testedPlayer' in input.dataset) {
    const {testedPlayer, testedLift} = input.dataset;
    const previous = testedMax(testDate,testedPlayer,testedLift);
    const value = input.value === '' ? null : input.valueAsNumber;
    if (!validTestDate(testDate) || !input.validity.valid || !validMax(value)) {
      input.value = previous ?? '';
      notice.textContent = 'Choose a testing date and enter a max between 1 and 1500 lb.';
      return;
    }
    if (value === previous) return;
    if (!testingDates().includes(testDate) && testingDates().length < 2) {
      baselineDate = null;
      comparisonDate = '';
    }
    const week = state.testingWeeks[testDate] ??= {};
    const maxes = week[testedPlayer] ??= [];
    while (maxes.length < lifts.length) maxes.push(null);
    maxes[testedLift] = value;
    if (maxes.every(max => max === null)) delete week[testedPlayer];
    if (!Object.keys(week).length) delete state.testingWeeks[testDate];
    refreshTesting();
    refreshRosterTiers();
    save('Tested max saved.');
    return;
  }
  if (input.dataset.player) {
    const player = state.roster.find(p=>String(p.id)===input.dataset.player);
    if ('rack' in input.dataset) { player.rack = input.value.trim() || 'Unassigned'; save(); render(); return; }
    const index = Number(input.dataset.max), value = input.value === '' ? null : Number(input.value);
    if (!validMax(value) || !input.validity.valid) { input.value = player.maxes[index] ?? ''; notice.textContent = 'Enter a max between 1 and 1500 lb.'; return; }
    if (setWorkingMax(player,index,value)) save('Working max updated.');
  }
  if (input.id === 'restore' && input.files.length) {
    try {
      const restored = JSON.parse(await input.files[0].text());
      if (!validBackup(restored)) throw Error();
      if (!confirm('Replace this browser’s roster, plans and history with the backup?')) return;
      state = restored; editingLift = null; state.dailyWorkouts ??= {}; dailyDate = ''; draftsByDate.clear(); copiedWorkout = undefined; state.attendance ??= []; attendanceSetupOpen = false; state.performance ??= {}; state.testingWeeks ??= {}; state.exercises ??= defaultExercises(); lifts = liftNames(state);
      state.testingWeights ??= {};
      testDate = rosterTestingDates().at(-1) ?? '';
      weightStartDate = ''; weightEndDate = '';
      baselineDate = null; comparisonDate = '';
      programGroup = ''; programAthlete = ''; showProgramCards = false;
      reportDate = '';
      maxChangePlayer = ''; maxChangeLift = '';
      standardizeTrapBarName();
      save('Backup restored.'); render();
    } catch { notice.textContent = 'Choose a valid KFB pilot backup.'; }
  }
});
function validBackup(data) {
  if (!data) return false;
  const names = liftNames(data);
  return (data.coachPinHash === undefined || (typeof data.coachPinHash==='string' && /^[a-f0-9]{64}$/.test(data.coachPinHash)))
    && (data.settings === undefined || validTeamSettings(data.settings))
    && (data.masterRoster === undefined || (Array.isArray(data.masterRoster) && data.masterRoster.every(validMasterPlayer) &&
      new Set(data.masterRoster.map(player=>player.id)).size===data.masterRoster.length))
    && (data.attendanceStreakResetDate === undefined || validTestDate(data.attendanceStreakResetDate))
    && (data.burpeeTrackingStartDate === undefined || validTestDate(data.burpeeTrackingStartDate))
    && (data.exercises === undefined || (Array.isArray(data.exercises)
    && new Set(names.map(name=>name.toLowerCase())).size===names.length
    && data.exercises.every(exercise=>validExerciseName(exercise.name)
      && (exercise.equipment==='barbell' || (exercise.equipment==='dumbbell' && validIncrement(exercise.increment)))
      && (exercise.archived===undefined || typeof exercise.archived==='boolean'))))
    && Array.isArray(data.roster) && data.roster.every(p=>p && Number.isSafeInteger(p.id) && typeof p.name==='string' && typeof p.rack==='string' && (p.archived===undefined || typeof p.archived==='boolean') && Array.isArray(p.maxes) && p.maxes.length===names.length && p.maxes.every(validMax))
    && new Set(data.roster.map(p=>p.id)).size===data.roster.length
    && data.roster.every(p=>p.offSeasonSport===undefined || typeof p.offSeasonSport==='boolean')
    && data.roster.every(p=>p.burpeesClearedThrough===undefined || validTestDate(p.burpeesClearedThrough))
    && data.roster.every(p=>p.burpeeSportHistory===undefined || validDatedFlags(p.burpeeSportHistory))
    && names.every(l=>Array.isArray(data.plans?.[l]) && data.plans[l].length>=1 && data.plans[l].length<=5 && data.plans[l].every(s=>s && Number.isInteger(s.reps) && s.reps>=1 && s.reps<=100 && Number.isFinite(s.percent) && s.percent>=1 && s.percent<=150))
    && Array.isArray(data.history) && data.history.every(h=>h && Array.isArray(h.players) && h.players.every(p=>p && Array.isArray(p.sets) && p.sets.every(s=>s && (s.weight===null || Number.isFinite(s.weight)) && Number.isInteger(s.reps))))
    && (data.testingWeeks === undefined || (data.testingWeeks && typeof data.testingWeeks === "object" && !Array.isArray(data.testingWeeks)
      && Object.entries(data.testingWeeks).every(([date,week]) => validTestDate(date) && week && typeof week === "object" && !Array.isArray(week)
        && Object.entries(week).every(([id,maxes]) => data.roster.some(p=>String(p.id)===id) && Array.isArray(maxes) && maxes.length<=names.length && maxes.every(validMax)))))
    && (data.testingWeights === undefined || (data.testingWeights && typeof data.testingWeights==='object' && !Array.isArray(data.testingWeights)
      && Object.entries(data.testingWeights).every(([date,weights])=>validTestDate(date) && weights && typeof weights==='object' && !Array.isArray(weights)
        && Object.entries(weights).every(([id,weight])=>data.roster.some(player=>String(player.id)===id) && weight!==null && validMax(weight)))))
    && data.roster.every(p=>bioFields.every(({key})=>p[key]===undefined || validMax(p[key])))
    && data.roster.every(p=>p.helmetStickers===undefined || (Array.isArray(p.helmetStickers)
      && p.helmetStickers.every(sticker=>sticker && validTestDate(sticker.date) && validHelmetStickerMessage(sticker.message)
        && (sticker.unread===undefined || typeof sticker.unread==='boolean'))))
    && (data.performance === undefined || (data.performance && typeof data.performance === 'object' && !Array.isArray(data.performance)
      && Object.entries(data.performance).every(([date,week])=>validTestDate(date) && week && typeof week === 'object' && !Array.isArray(week)
        && Object.entries(week).every(([id,record])=>data.roster.some(p=>String(p.id)===id)
          && record && typeof record === 'object' && !Array.isArray(record)
          && Object.entries(record).every(([key,value])=>performanceTests.some(test=>test.key===key) && validMax(value))))))
    && (data.attendance === undefined || (Array.isArray(data.attendance)
      && data.attendance.every(entry=>entry && data.roster.some(player=>player.id===entry.playerId)
        && validTestDate(entry.date) && typeof entry.name==='string' && typeof entry.group==='string'
        && (entry.bodyWeightCleared===undefined || typeof entry.bodyWeightCleared==='boolean')
        && (entry.weight===null || (Number.isFinite(entry.weight) && entry.weight>=0.1 && entry.weight<=1500)))))
    && (data.dailyWorkouts === undefined || (data.dailyWorkouts && typeof data.dailyWorkouts==='object' && !Array.isArray(data.dailyWorkouts)
      && Object.entries(data.dailyWorkouts).every(([date,blocks])=>validTestDate(date) && validDailyBlocks(blocks,names))))
    && (data.deletedWorkoutDates === undefined || (Array.isArray(data.deletedWorkoutDates) && data.deletedWorkoutDates.every(validTestDate)))
    && (data.tierNames === undefined || (data.tierNames && typeof data.tierNames==='object' && !Array.isArray(data.tierNames)
      && Object.entries(data.tierNames).every(([id,name])=>strengthStandards.some(tier=>tier.id===id) && validTierName(name))))
    && (data.tierColors === undefined || (data.tierColors && typeof data.tierColors==='object' && !Array.isArray(data.tierColors)
      && Object.entries(data.tierColors).every(([id,color])=>strengthStandards.some(tier=>tier.id===id) && validColor(color))))
    && Array.isArray(data.tests) && data.tests.every(t=>t && validMax(t.from) && validMax(t.to));
}
document.addEventListener('submit', e => {
  const form = e.target;
  if (form.id==='master-player-form' || form.id==='master-import') {
    e.preventDefault();
    if (view!=='masterRoster' || !coachUnlocked) return;
    if (form.id==='master-import') {
      void importMasterRoster(form);
      return;
    }
    const fields = new FormData(form);
    const id = Number(form.dataset.playerId);
    const previous = state.masterRoster.find(player=>player.id===id && !player.archived);
    if (id && !previous) return;
    const player = {...previous,...Object.fromEntries(masterFields.map(({key})=>[key,fields.get(key).trim()])),
      id:id || Math.max(0,...state.masterRoster.map(player=>player.id))+1};
    if (!validMasterPlayer(player)) {
      notice.textContent = 'Enter a name, a four-digit graduation year, a jersey number of up to three digits, and valid email addresses. Only the name is required.';
      return;
    }
    state.masterRoster = previous ? state.masterRoster.map(entry=>entry===previous?player:entry) : [...state.masterRoster,player];
    masterEditId = null;
    save('Master Roster player saved.');
    render();
    return;
  }
  if (form.id==='team-settings') {
    e.preventDefault();
    if (view==='settings' && coachUnlocked && !form.querySelector('#save-team-settings').disabled) saveTeamSettings(form);
    return;
  }
  if (form.id==='coach-passcode-form') {
    e.preventDefault();
    if (view==='settings' && coachUnlocked) void changeCoachPasscode(form);
    return;
  }
  if (form.id==='award-sticker-form') {
    e.preventDefault();
    if (view!=='roster' || !coachUnlocked) return;
    const player = activeRoster().find(player=>player.id===Number(form.elements.playerId.value));
    if (!player) return;
    const message = form.elements.message.value.trim();
    if (!validHelmetStickerMessage(message)) {
      document.querySelector('#award-sticker-error').hidden = false;
      form.elements.message.focus();
      return;
    }
    (player.helmetStickers ??= []).push({message,date:checkInDate(),unread:true});
    save(`Awarded a helmet sticker to ${player.name}.`);
    form.closest('dialog').close();
    return;
  }
  if (form.dataset.dumbbellEstimates) {
    e.preventDefault();
    if (view!=='roster' || !coachUnlocked) return;
    const rule = dumbbellEstimateRules.find(rule=>rule.id===form.dataset.dumbbellEstimates);
    const estimates = rule && dumbbellEstimates(rule,form.elements.replaceExisting.checked);
    if (!estimates?.rows.length) return;
    for (const {player,estimate} of estimates.rows) setWorkingMax(player,estimates.targetIndex,estimate);
    save(`Updated ${rule.title} working maxes for ${estimates.rows.length} ${estimates.rows.length===1?'player':'players'}.`);
    render();
    document.querySelector(`#${rule.id}-estimates summary`)?.focus();
    return;
  }
  if (form.dataset.tierNameForm) {
    e.preventDefault();
    const tier = strengthStandards.find(tier=>tier.id===form.dataset.tierNameForm);
    if (view!=='liftingTiers' || !coachUnlocked || !tier) return;
    const name = form.elements.tierName.value.trim();
    const color = form.elements.tierColor.value.toLowerCase();
    if (!validTierName(name)) {
      notice.textContent = `Enter a tier name of 1 to ${maxTierNameLength} characters.`;
      return;
    }
    if (!validColor(color)) {
      notice.textContent = 'Choose a valid tier color.';
      return;
    }
    (state.tierNames ??= {})[tier.id] = name;
    state.tierColors ??= {};
    if (color===tier.color) delete state.tierColors[tier.id];
    else state.tierColors[tier.id] = color;
    save('Tier saved.');
    render();
    document.querySelector(`[data-edit-tier="${tier.id}"]`).focus();
    return;
  }
  if (form.id === 'coach-unlock') { e.preventDefault(); void unlockCoach(form); return; }
  if (form.id === 'daily-lift-form') {
    e.preventDefault();
    if (!coachUnlocked || !validTestDate(dailyDate)) return;
    if (!validDailyBlocks(dailyDraft,lifts)) {
      notice.textContent = 'Fill in each exercise. Linked lifts need reps (such as 5 or 5/5) and one percentage or one per round.';
      return;
    }
    state.dailyWorkouts[dailyDate] = structuredClone(dailyDraft);
    save(`Workout posted for ${shortDate(dailyDate)}.`);
    render();
    return;
  }
  if (form.id === 'player-check-in') {
    e.preventDefault();
    const player = activeRoster().find(p=>p.id===selectedPlayerId);
    const fields = new FormData(form);
    const date = fields.get('date');
    const mode = teamSettings().weighIn;
    const rawWeight = mode==='off' ? '' : fields.get('weight');
    const weight = rawWeight ? Number(rawWeight) : null;
    if (!player || !validTestDate(date) || date>checkInDate() ||
      (weight===null ? mode==='required' : !Number.isFinite(weight) || weight<0.1 || weight>1500)) {
      notice.textContent = 'Enter a valid workout date and body weight.';
      return;
    }
    const index = state.attendance.findIndex(record=>record.playerId===player.id && record.date===date);
    const entry = {playerId:player.id,name:player.name,group:player.rack,date,weight:weight??state.attendance[index]?.weight??null};
    if (weight===null && state.attendance[index]?.bodyWeightCleared) entry.bodyWeightCleared = true;
    if (index>=0) state.attendance[index] = entry;
    else state.attendance.push(entry);
    selectedWorkoutDate = date;
    calendarMonth = date.slice(0,7); calendarOpen = false;
    save('Check-in saved.');
    view = 'playerWorkout';
    render();
    return;
  }
  if (form.id === 'player-login' || form.id === 'publish-workout') {
    e.preventDefault();
    void submitPortal(form);
    return;
  }
  if ('liftForm' in form.dataset) {
    const index = form.dataset.editIndex===undefined ? null : Number(form.dataset.editIndex);
    e.preventDefault();
    const fields = new FormData(form);
    const name = String(fields.get('liftName')).trim();
    const equipment = fields.get('equipment');
    const increment = Number(fields.get('increment'));
    if (view!=='liftSettings' || !coachUnlocked) return;
    if (!validExerciseName(name) || lifts.some((l,i)=>i!==index && l.toLowerCase()===name.toLowerCase())) {
      notice.textContent = 'Enter a unique lift name. You can restore a previously removed lift.';
      return;
    }
    if (!['barbell','dumbbell'].includes(equipment) || (equipment==='dumbbell' && !validIncrement(increment))) {
      notice.textContent = 'Choose valid equipment and a dumbbell increment between 0.25 and 100 lb.';
      return;
    }
    const existing = state.exercises[index];
    if (index!==null && !existing) return;
    if (existing) {
      if (name!==existing.name) renameLift(existing.name,name);
      Object.assign(existing,{name,equipment,increment:equipment==='dumbbell'?increment:5});
      editingLift = null;
    } else {
      state.exercises.push({name,equipment,increment:equipment==='dumbbell'?increment:5});
      state.plans[name] = structuredClone(initial.plans.Squat);
      for (const player of state.roster) player.maxes.push(null);
    }
    lifts = liftNames(state);
    save(existing?`Updated ${name}.`:`Added ${name}.`);
    render();
    return;
  }
  if ('reviewPlayer' in form.dataset) {
    e.preventDefault();
    if (!coachUnlocked || view!=='dailyLiftingReport') return;
    const player = state.roster.find(p => p.id === Number(form.dataset.reviewPlayer));
    const liftIndex = Number(form.dataset.reviewLift);
    const input = form.querySelector('input');
    const value = input.valueAsNumber;
    if (!player || player.archived || !lifts[liftIndex] || state.exercises[liftIndex].archived || !input.validity.valid || !validMax(value)) return;
    if (!setWorkingMax(player,liftIndex,value)) return;
    save(`${player.name}’s ${lifts[liftIndex].toLowerCase()} working max updated to ${value} lb.`);
    const selector = `[data-review-player="${player.id}"][data-review-lift="${liftIndex}"] input`;
    for (const matchingInput of screen.querySelectorAll(selector)) matchingInput.value = value;
    return;
  }
  if (form.id === 'add-player') {
    e.preventDefault();
    const fields = new FormData(form);
    const name = String(fields.get('playerName')).trim();
    const maxes = lifts.map((_,index) => {
      const value = fields.get(`max${index}`);
      return value ? Number(value) : null;
    });
    if (!name || !maxes.every(validMax)) {
      notice.textContent = 'Enter a player name and working maxes between 1 and 1500 lb, or leave maxes blank.';
      return;
    }
    const id = Math.max(0,...state.roster.map(p=>p.id))+1;
    const bio = {height:readHeight(form.querySelector('[data-height-picker]')),weight:fields.get('weight') ? Number(fields.get('weight')) : null};
    if (!Object.values(bio).every(validMax)) return;
    state.roster.push({id,name,...bio,rack:String(fields.get('rack')).trim() || 'Unassigned',maxes});
    save(`Added ${name} to the roster.`);
    form.reset();
    render();
    document.querySelector('#new-player-name').focus({preventScroll:true});
    return;
  }
  if (form.dataset.rosterRename!==undefined) {
    e.preventDefault();
    if (view!=='roster' || !coachUnlocked || !editingRoster) return;
    const player = activeRoster().find(player=>player.id===Number(form.dataset.rosterRename));
    if (!player) return;
    const input = form.elements.playerName;
    const name = input.value.trim();
    if (!name) {
      notice.textContent = 'Enter a player name.';
      input.focus();
      return;
    }
    if (name!==player.name) renameRosterPlayer(player,name);
    input.value = player.name;
    input.setAttribute('aria-label',`Name of ${player.name}`);
    return;
  }
  if (form.id !== 'import') return;
  e.preventDefault();
  const rows = e.target.querySelector('textarea').value.split(/\r?\n/).filter(row=>row.trim()).map(row=>row.split('\t').map(cell=>cell.trim()));
  if (rows[0]?.[0].toLowerCase()==='name' && (!rows[0][1] || ['group','rack'].includes(rows[0][1].toLowerCase()))) rows.shift();
  if (!rows.length || rows.some(row=>!row[0] || row.slice(lifts.length+2).some(Boolean) || row.slice(2).some(m=>m && !validMax(Number(m))))) {
    notice.textContent = 'Enter one name per line. If you include groups or maxes, use tabs between columns and leave unknown maxes blank.'; return;
  }
  let nextId = Math.max(0,...state.roster.map(p=>p.id))+1;
  for (const row of rows) state.roster.push({id:nextId++,name:row[0],rack:row[1]||'Unassigned',maxes:lifts.map((_,i)=>row[i+2]?Number(row[i+2]):null)});
  save(`Added ${rows.length} player${rows.length===1?'':'s'}.`); render();
});
function renameRosterPlayer(player,name) {
  const records = [...state.tests,...state.attendance,...state.history.flatMap(session=>session.players)];
  for (const record of records) {
    if (recordPlayer(record)?.id!==player.id) continue;
    record.playerId = player.id;
    record.name = name;
  }
  player.name = name;
  save(`Saved the name ${name}.`);
}
async function deleteArchivedPlayer(id) {
  const player = state.roster.find(p => p.id === id && p.archived);
  if (!player || !confirm(`Permanently delete ${player.name} and their identifiable workout and testing records from this app? This cannot be undone.`)) return;
  if (player.portalId) {
    try { await portalRequest('revoke',{id:player.portalId}); }
    catch(error) { notice.textContent = error.message; return; }
  }
  const uniqueName = state.roster.filter(p => p.name === player.name).length === 1;
  state.tests = state.tests.filter(record => record.playerId == null
    ? !(uniqueName && record.name === player.name)
    : record.playerId !== id);
  for (const session of state.history) {
    session.players = session.players.filter(record => {
      if (record.playerId != null) return record.playerId !== id;
      if (uniqueName && record.name === player.name) return false;
      return rosterPlayerForResult(record)?.id !== id;
    });
  }
  state.history = state.history.filter(session => session.players.length);
  for (const dates of [state.testingWeeks, state.performance, state.testingWeights]) {
    for (const [date, records] of Object.entries(dates)) {
      delete records[id];
      if (!Object.keys(records).length) delete dates[date];
    }
  }
  state.attendance = state.attendance.filter(entry => entry.playerId !== id);
  state.roster = state.roster.filter(p => p.id !== id);
  save(`${player.name} permanently deleted.`);
  render();
}
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (view==='workoutDisplay' && b.id==='unlock-burpee-list' && !coachUnlocked) {
    unlockWorkoutDisplay = true;
    view = 'coachPin';
    render();
    return;
  }
  notice.textContent = '';
  if (view==='attendance' && coachUnlocked) {
    if (b.id==='attendance-setup') {
      attendanceSetupOpen = !attendanceSetupOpen;
      render();
      document.querySelector('#attendance-setup').focus();
      return;
    }
    if (b.dataset.attendanceMove!==undefined) {
      moveAttendancePlayer(Number(b.dataset.attendanceMove),b.closest('[data-attendance-drop]').dataset.attendanceDrop==='roster');
      return;
    }
  }
  if (view==='settings' && coachUnlocked && b.id==='remove-team-logo') {
    if (saveTeamLogo('')) {
      document.querySelector('#team-logo-status').textContent = 'Logo removed.';
      document.querySelector('#team-logo-upload').focus();
    }
    return;
  }
  if (view==='masterRoster' && coachUnlocked) {
    const sortKey = b.dataset.masterSort;
    if (masterPositionFields.some(field=>field.key===sortKey)) {
      masterPositionSort = {key:sortKey,descending:masterPositionSort.key===sortKey && !masterPositionSort.descending};
      const table = b.closest('table');
      table.tHead.innerHTML = masterRosterHead();
      table.tBodies[0].innerHTML = masterRosterRows(state.masterRoster.filter(player=>!player.archived));
      table.querySelector(`[data-master-sort="${sortKey}"]`).focus({preventScroll:true});
      return;
    }
    if (b.dataset.masterEdit!==undefined || b.id==='cancel-master-edit') {
      masterEditId = b.id==='cancel-master-edit' ? null : Number(b.dataset.masterEdit);
      render();
      document.querySelector('#master-player-form input')?.focus();
      return;
    }
    const id = Number(b.dataset.masterArchive ?? b.dataset.masterRestore ?? b.dataset.masterDelete);
    const player = state.masterRoster.find(entry=>entry.id===id);
    if (player) {
      if (b.dataset.masterDelete) {
        if (!player.archived || !confirm(`Permanently delete ${player.name} from the Master Roster?`)) return;
        state.masterRoster = state.masterRoster.filter(entry=>entry!==player);
      } else {
        state.masterRoster = state.masterRoster.map(entry=>entry===player?{...entry,archived:Boolean(b.dataset.masterArchive)}:entry);
      }
      masterEditId = null;
      save('Master Roster updated.');
      render();
      return;
    }
  }
  if (view==='settings' && coachUnlocked && b.id==='reset-attendance-streaks') {
    if (!confirm('Reset every player’s attendance streak to zero? Counting starts with the next posted date after today. Attendance history is kept.')) return;
    state.attendanceStreakResetDate = checkInDate();
    save('All attendance streaks reset to zero.');
    return;
  }
  if (view==='dailyBodyWeight' && coachUnlocked && b.hasAttribute('data-body-weight-player')) {
    bodyWeightPlayerId = b.dataset.bodyWeightPlayer ? Number(b.dataset.bodyWeightPlayer) : null;
    render();
    document.querySelector('#body-weight-heading')?.focus();
    return;
  }
  if (view==='dailyBodyWeight' && coachUnlocked && ['clear-all-body-weight-history','cancel-clear-all-weigh-ins'].includes(b.id)) {
    const open = b.id==='clear-all-body-weight-history';
    const panel = document.querySelector('#clear-weigh-ins-confirmation');
    const toggle = document.querySelector('#clear-all-body-weight-history');
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
    (open ? document.querySelector('#cancel-clear-all-weigh-ins') : toggle).focus();
    return;
  }
  if (view==='dailyBodyWeight' && coachUnlocked && ['clear-body-weight-history','confirm-clear-all-weigh-ins'].includes(b.id)) {
    const all = b.id==='confirm-clear-all-weigh-ins';
    if (all && document.querySelector('#clear-weigh-ins-confirmation')?.hidden!==false) return;
    const weights = recordedBodyWeights({excludeCleared:true});
    const player = all ? null : reportPlayers().find(({id})=>id===bodyWeightPlayerId);
    if (all ? !weights.size : !player || !weights.has(player.id)) return;
    if (!all && !confirm(`Clear ${player.name}’s weigh-in history from Daily Body Weight? Workout attendance and burpee records will be kept.`)) return;
    const previous = state.attendance;
    state.attendance = previous.map(entry=>!entry.bodyWeightCleared && (all || entry.playerId===player.id) &&
      weights.get(entry.playerId)?.has(entry.date)
      ? {...entry,bodyWeightCleared:true} : entry);
    if (!save(all?'All weigh-in history cleared.':'Weigh-in history cleared.')) {
      state.attendance = previous;
      return;
    }
    render();
    document.querySelector('#body-weight-heading')?.focus();
    return;
  }
  if (view==='roster' && coachUnlocked && b.id==='toggle-roster-edit') {
    editingRoster = !editingRoster;
    render();
    document.querySelector('#toggle-roster-edit').focus();
    return;
  }
  if (view==='roster' && coachUnlocked && b.dataset.awardSticker!==undefined) {
    const player = activeRoster().find(player=>player.id===Number(b.dataset.awardSticker));
    if (!player) return;
    const dialog = document.querySelector('#award-sticker-dialog');
    const form = document.querySelector('#award-sticker-form');
    form.reset();
    form.elements.playerId.value = player.id;
    document.querySelector('#award-sticker-player').textContent = player.name;
    document.querySelector('#award-sticker-error').hidden = true;
    document.querySelector('#sticker-manage-status').textContent = '';
    manageHelmetStickers(player);
    dialog.showModal();
    return;
  }
  if (view==='roster' && coachUnlocked && b.dataset.deleteSticker!==undefined) {
    const dialog = document.querySelector('#award-sticker-dialog');
    if (!dialog.open || b.closest('dialog')!==dialog) return;
    const form = document.querySelector('#award-sticker-form');
    const player = activeRoster().find(player=>player.id===Number(form.elements.playerId.value));
    const index = Number(b.dataset.deleteSticker);
    if (!player?.helmetStickers?.[index]) return;
    player.helmetStickers.splice(index,1);
    save('Helmet sticker deleted.');
    document.querySelector('#sticker-manage-status').textContent = notice.textContent;
    manageHelmetStickers(player);
    document.querySelector('#sticker-manage-heading').focus();
    return;
  }
  if (view==='playerPerformanceCard' && b.dataset.viewSticker!==undefined) {
    const player = activeRoster().find(player=>player.id===selectedPlayerId);
    const sticker = player?.helmetStickers?.[Number(b.dataset.viewSticker)];
    if (!sticker) return;
    document.querySelector('#sticker-message-text').textContent = sticker.message;
    document.querySelector('#sticker-message-date').textContent = shortDate(sticker.date);
    document.querySelector('#sticker-message-dialog').showModal();
    return;
  }
  if ('closeStickerDialog' in b.dataset) {
    b.closest('dialog')?.close();
    return;
  }
  if (view==='liftingTiers' && coachUnlocked && b.dataset.editTier) {
    const form = document.getElementById(b.getAttribute('aria-controls'));
    if (!form) return;
    form.hidden = !form.hidden;
    b.setAttribute('aria-expanded', String(!form.hidden));
    b.textContent = form.hidden ? 'Edit' : 'Cancel';
    b.setAttribute('aria-label', `${b.textContent} ${strengthTierName(strengthStandards.find(tier=>tier.id===b.dataset.editTier))} tier`);
    form.reset();
    if (!form.hidden) {
      form.elements.tierName.focus();
      form.elements.tierName.select();
    }
    return;
  }
  if (view==='roster' && coachUnlocked && b.dataset.rosterSort) {
    sortRoster(b.dataset.rosterSort);
    return;
  }
  if (view==='dailyLift' && coachUnlocked && b.id==='display-posted-workout' && state.dailyWorkouts[dailyDate]) {
    view = 'workoutDisplay';
    render();
    screen.querySelector('h1')?.focus();
    return;
  }
  if (view==='dailyLift' && coachUnlocked && ['delete-posted-workout','cancel-workout-delete','confirm-workout-delete'].includes(b.id)) {
    const panel = document.querySelector('#workout-delete-confirmation');
    const toggle = document.querySelector('#delete-posted-workout');
    if (!panel || !state.dailyWorkouts[dailyDate]) return;
    if (b.id==='delete-posted-workout') {
      panel.hidden = false;
      toggle.setAttribute('aria-expanded','true');
      document.querySelector('#confirm-workout-delete').focus();
      return;
    }
    if (b.id==='cancel-workout-delete') {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded','false');
      toggle.focus();
      return;
    }
    if (panel.hidden) return;
    delete state.dailyWorkouts[dailyDate];
    state.deletedWorkoutDates ??= [];
    if (!state.deletedWorkoutDates.includes(dailyDate)) state.deletedWorkoutDates.push(dailyDate);
    draftsByDate.delete(dailyDate);
    dailyDraft = [emptyBlock()];
    showProgramCards = false;
    save(`Deleted the workout for ${shortDate(dailyDate)}.`);
    render();
    document.querySelector('.workout-calendar summary')?.focus();
    return;
  }
  if (view==='roster' && coachUnlocked && ['delete-testing-day','cancel-testing-delete','confirm-testing-delete'].includes(b.id)) {
    const panel = document.querySelector('#testing-delete-confirmation');
    if (b.id==='cancel-testing-delete') {
      panel.hidden = true;
      document.querySelector('#delete-testing-day').focus();
      return;
    }
    if (!rosterTestingDates().includes(testDate)) return;
    if (b.id==='delete-testing-day') {
      panel.hidden = false;
      document.querySelector('#confirm-testing-delete').focus();
      return;
    }
    if (panel.hidden) return;
    const date = testDate;
    delete state.testingWeeks[date];
    delete state.performance[date];
    delete state.testingWeights[date];
    testDate = rosterTestingDates().at(-1) ?? '';
    if (baselineDate===date) baselineDate = null;
    if (comparisonDate===date) comparisonDate = '';
    save(`Deleted testing day ${shortDate(date)}.`);
    render();
    return;
  }
  if (b.dataset.deletePlayer) {
    if (view!=='roster' || !coachUnlocked || !editingRoster) return;
    deleteArchivedPlayer(Number(b.dataset.deletePlayer));
    return;
  }
  if (view==='liftSettings' && coachUnlocked && (b.dataset.editExercise!==undefined || b.id==='cancel-lift-edit')) {
    editingLift = b.id==='cancel-lift-edit' ? null : Number(b.dataset.editExercise);
    render();
    if (editingLift!==null) document.querySelector('#lift-editor input')?.focus();
    return;
  }
  if (view==='liftSettings' && coachUnlocked && b.dataset.deleteExercise!==undefined) {
    permanentlyDeleteLift(Number(b.dataset.deleteExercise));
    return;
  }
  if (b.dataset.toggleExercise !== undefined) {
    const exercise = state.exercises[Number(b.dataset.toggleExercise)];
    exercise.archived = !exercise.archived;
    save(exercise.archived ? `${exercise.name} removed.` : `${exercise.name} restored.`);
    render();
    return;
  }
  if (b.dataset.removePlayer || b.dataset.restorePlayer) {
    if (view!=='roster' || !coachUnlocked || !editingRoster) return;
    const removing = Boolean(b.dataset.removePlayer);
    const id = Number(b.dataset.removePlayer || b.dataset.restorePlayer);
    const player = state.roster.find(p => p.id === id);
    if (!player || Boolean(player.archived) === removing) return;
    player.archived = removing;
    save(removing ? `${player.name} archived.` : `${player.name} restored to the roster.`);
    render();
    return;
  }
  if (b.dataset.openPlayer) {
    selectedWorkoutDate = checkInDate(); calendarMonth = ''; calendarOpen = false;
    selectedPlayerId = Number(b.dataset.openPlayer);
    view = 'playerCheckIn';
    render();
    return;
  }
  const hasWorkoutCalendar = ['dailyLift','playerWorkout','dailyLiftingReport'].includes(view);
  if (hasWorkoutCalendar && b.dataset.calendarStep) {
    const date = view==='dailyLiftingReport' ? reportCalendarDate() : view==='dailyLift' ? dailyDate : selectedWorkoutDate;
    const month = new Date((calendarMonth || date.slice(0,7))+'-01T00:00:00Z');
    month.setUTCMonth(month.getUTCMonth()+Number(b.dataset.calendarStep));
    calendarMonth = month.toISOString().slice(0,7); calendarOpen = true;
    render();
    document.querySelector(`[data-calendar-step="${b.dataset.calendarStep}"]`)?.focus();
    return;
  }
  if (hasWorkoutCalendar && b.dataset.workoutDate) {
    chooseWorkoutDate(b.dataset.workoutDate); return;
  }
  if (b.dataset.dailyAction && coachUnlocked) {
    const block = Number(b.dataset.block);
    const item = Number(b.dataset.item);
    switch (b.dataset.dailyAction) {
      case 'copy':
        if (!validDailyBlocks(dailyDraft,lifts)) {
          notice.textContent = 'Complete the workout before copying it.';
          return;
        }
        copiedWorkout = {date:dailyDate,blocks:structuredClone(dailyDraft)};
        notice.textContent = 'Workout copied. Choose another date and tap Paste workout.';
        break;
      case 'paste': {
        if (!copiedWorkout || copiedWorkout.date===dailyDate) return;
        const hasDraft = dailyDraft.some(block=>block.name.trim() || block.items.some(item=>item.name.trim() || item.dose.trim() || item.lift || item.load.trim()));
        if ((state.dailyWorkouts[dailyDate] || hasDraft) &&
            !confirm('Replace the workout in the editor for this date? The posted workout will only change when you save.')) return;
        dailyDraft = copiedWorkout.blocks.map(block=>({...block,
          items:block.items.map(item=>({...item,id:crypto.randomUUID()}))
        }));
        notice.textContent = 'Workout pasted. Review it and submit when ready.';
        break;
      }
      case 'add-block': dailyDraft.push(emptyBlock()); break;
      case 'remove-block': dailyDraft.splice(block,1); break;
      case 'add-item': dailyDraft[block].items.push(emptyMovement()); break;
      case 'remove-item': dailyDraft[block].items.splice(item,1); break;
    }
    render(); return;
  }
  if (b.dataset.view) {
    if (b.dataset.view==='home') { unlockWorkoutDisplay = false; lockCoach(); }
    if (view!==b.dataset.view) { calendarMonth = ''; calendarOpen = false; }
    view=b.dataset.view; render(); return;
  }
  if (view==='dailyLift' && coachUnlocked && b.id==='toggle-program-cards') {
    showProgramCards = !showProgramCards;
    render();
    if (showProgramCards) document.querySelector('#program-cards')?.scrollIntoView({block:'start'});
    return;
  }
  if (view==='dailyLift' && coachUnlocked && b.id==='print-program-cards') window.print();
  if (b.id==='export') {
    const panel = document.querySelector('#backup-panel');
    const field = document.querySelector('#backup-text');
    const download = document.querySelector('#download-backup');
    const share = document.querySelector('#share-backup');
    if (download.hasAttribute('href')) URL.revokeObjectURL(download.href);
    field.value = JSON.stringify(state,null,2);
    const file = backupFile(field.value);
    download.href = URL.createObjectURL(file);
    share.hidden = !navigator.share || !navigator.canShare?.({files:[file]});
    panel.hidden = false;
    document.querySelector('#copy-backup').focus();
  }
  if (view==='backup' && b.id==='share-backup') {
    const json = document.querySelector('#backup-text').value;
    const status = document.querySelector('#backup-status');
    navigator.share({files:[backupFile(json)]})
      .catch(error=>{
        if (error.name!=='AbortError') status.textContent = 'The share sheet could not open. Use Copy backup.';
      });
    return;
  }
  if (b.id==='copy-backup') {
    const field = document.querySelector('#backup-text');
    const status = document.querySelector('#backup-status');
    const selectBackup = () => {
      field.focus();
      field.select();
      field.setSelectionRange(0,field.value.length);
      status.textContent = 'Backup text selected. Use Copy, or tap Download JSON.';
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(field.value)
        .then(()=>{ status.textContent = 'Backup copied.'; })
        .catch(selectBackup);
    } else selectBackup();
  }
});
if (standardizeTrapBarName()) save();
render();
