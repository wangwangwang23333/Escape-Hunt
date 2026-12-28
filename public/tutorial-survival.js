// The printable example and the activity share the same room and damage views.
function panel(title, note, body, why) {
  const html = `<div class="tsv-panel">
    <div class="tsv-heading"><strong>${title}</strong><span>${note}</span></div>
    ${body}
  </div>`;
  return {html, why};
}

function example(key, label, title, note, body, why) {
  return {key, label, ...panel(title, note, body, why), activity:activities[key]};
}

// Each activity only holds primitive selections. Guided clicks use the same
// keys as manual clicks. The next step depends on those selections alone.
function activity(initial, view, act, next) {
  return {init:() => ({...initial}), view, act, next};
}

function button(key, text, on, disabled=false) {
  return `<button type="button" data-example="${key}" aria-pressed="${on}"${disabled ? ' disabled' : ''}>${text}</button>`;
}

function options(items, selected, group) {
  return `<div class="tsv-options" role="group" aria-label="${group}">${items.map(([k, name, disabled]) => button(k, name, k === selected, disabled)).join('')}</div>`;
}

function facts(...items) {
  return `<div class="tsv-facts">${items.map(([label, value]) => `<div><span>${label}</span>${value}</div>`).join('')}</div>`;
}

const gas = [1, 2, 2, 3, 3, 4];
const delta = n => `<b class="tsv-${n ? 'loss' : 'safe'}">${n ? '−' + n : '0'}</b>`;
const gain = value => `<b class="tsv-safe">${value}</b>`;

function table(label, headers, rows) {
  return `<table class="tsv-table" aria-label="${label}">
    <thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([head, ...cells]) => `<tr><th scope="row">${head}</th>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

function votes(choice) {
  const counts = [['B1', 4], ['B3', 4], ['B5', 0], ['B7', null]];
  counts.find(([f]) => f === (choice || 'B5'))[1]++;
  const top = Math.max(...counts.map(([, n]) => n));
  return `<div class="tsv-votes${choice ? ' tsv-ballot' : ''}">${counts.map(([floor, n]) => {
    const old = n === null;
    const hit = old || n === top;
    const status = old ? '旧毒区' : hit ? '新增毒区' : '未中毒';
    const label = choice && !old ? button(floor, '投 ' + floor, choice === floor) : `<b>${floor}</b>`;
    return `<div class="tsv-vote tsv-${old ? 'old' : hit ? 'new' : 'clear'}">
      ${label}
      <span class="tsv-count">${old ? '不可投' : n + ' 票'}</span>
      <span class="tsv-track" aria-hidden="true">${old ? '' : '<i></i>'.repeat(n)}</span>
      <strong>${status}</strong><span>${hit ? delta(gas[1]) + ' 血' : gain('无伤')}</span>
    </div>`;
  }).join('')}</div>`;
}

function rounds() {
  const base = gas[3];
  return `<div class="tsv-rounds">${gas.map((n, i) =>
    `<div><span>第 ${i + 1} 轮</span>${delta(n)}</div>`
  ).join('')}</div>` + table('第 4 轮化学家的三种选择',
    ['第 4 轮化学家', '旧毒 B301', '新毒 B206'], [
      ['不用技能', delta(base), delta(base)],
      ['加强新毒', delta(base), delta(base + 2)],
      ['给 B301 减伤', delta(base - 2), delta(base)]
    ]);
}

function rooms(round, detox='B404', choose=false) {
  const both = round === 4;
  const room = (name, hit, eligible=false) => {
    const label = `<span>${name}</span>${delta(hit ? gas[round - 1] : 0)}`;
    if (choose && eligible) return button(name, label, name === detox);
    return `<div class="tsv-${hit ? 'toxic' : 'clean'}">${label}</div>`;
  };
  return `<div class="tsv-rooms">
    <strong>${both ? '第 4 轮 · B5 也中毒' : '第 3 轮 · B4 先中毒'}</strong>
    <div class="tsv-levels">
      <b>B4</b>${room('B501<br>大仓库', both)}${room('B404', !both || detox !== 'B404', both)}${room('B405', !both || detox !== 'B405', both)}
      <b>B5</b>${room('B505', both)}
    </div>
    <span>${!both ? 'B501 跨两层，暂时安全' : detox ? 'B101 秘密为 ' + detox + ' 解毒' : '可选 B404 或 B405 解毒'}</span>
  </div>`;
}

function supplies() {
  const rows = [
    ['普通房 · 交齐', gas[3], 0],
    ['普通房 · 只交水', gas[3], 1],
    ['202 停机坪 · 没交', 0, 2],
    ['B204 餐厅', gas[3], null],
    ['餐厅＋防毒面具', 0, null]
  ];
  return table('毒气和水粮分别扣血', ['所在房间与上交情况', '毒气', '水粮', '余血'],
    rows.map(([site, g, r]) => [site, delta(g), r === null ? gain('免交') : delta(r), gain(8 - g - (r ?? 0))]));
}

function ballot({floor}) {
  const tie = floor === 'B5';
  const why = tie ? 'B1 和 B3 各得 4 票，并列最高。三个毒区内未防护的玩家都扣 2 血。'
    : floor + ' 得 5 票，成为新毒区。旧毒区 B7 永久有毒，不能再投。改投 B5 会怎样？';
  return panel('第 2 轮 · 9 张普通票', '改投最后 1 票，看哪些楼层中毒', votes(floor), why);
}

function chemist({round, skill}) {
  const base = gas[round - 1];
  const old = round === 1 ? 0 : Math.max(0, base - (skill === 'less' ? 2 : 0));
  const fresh = base + (skill === 'plus' ? 2 : 0);
  const buttons = gas.map((n, i) => button('round-' + (i + 1), `<span>第 ${i+1} 轮</span>${delta(n)}`, round === i+1));
  const controls = `<div class="tsv-rounds">${buttons.join('')}</div>` + options([
    ['none', '不用技能'], ['plus', '新毒区 +2'], ['less', 'B301 减伤', round === 1]
  ], skill, '化学家本轮技能');
  const result = facts([round === 1 ? 'B301 · 未中毒' : 'B301 · 旧毒区', delta(old)], ['B206 · 新毒区', delta(fresh)]);
  let why = round === 1 ? '首轮还没有旧毒区，化学家不能指定旧毒房减伤。' : '新旧毒区都按第 ' + round + ' 轮的伤害扣 ' + base + ' 血。';
  if (skill === 'plus') why = `化学家让本轮所有新毒区多扣 2 血，B206 共扣 ${fresh} 血。B301 不受技能影响。`;
  if (skill === 'less') why = `B301 少扣 2 血，本轮扣 ${old} 血，最低扣 0。仅这间房受保护，下轮失效。`;
  return panel('每轮毒气扣血', '选轮次，再选化学家的技能', controls + result, why);
}

function control({detox}) {
  const why = detox ?
    `B101 立即为 ${detox} 秘密解毒，之后永久生效。${detox === 'B404' ? 'B405' : 'B404'} 和大仓库仍扣 3 血。` :
    'B4、B5 都有毒时，B501 才扣血。控制室只能解除一间已有毒气的房间。';
  return panel('B101 控制室 · 选一间旧毒房', '第 4 轮行动时解毒',
    `<div class="tsv-pair">${rooms(3)}${rooms(4, detox, true)}</div>`, why);
}

function protection({site, water, food, mask}) {
  const cafe = site === 'cafe', helipad = site === 'helipad';
  const toxic = helipad || mask ? 0 : gas[3];
  const hunger = cafe ? 0 : 2 - Number(water) - Number(food);
  const places = options([['normal','普通房'],['helipad','202 停机坪'],['cafe','B204 餐厅']], site, '选择毒区内的房间');
  const gear = `<div class="tsv-options">
    ${button('water', cafe ? '水免交' : '交水', !cafe && water, cafe)}
    ${button('food', cafe ? '粮免交' : '交粮', !cafe && food, cafe)}
    ${button('mask', '防毒面具', mask)}
  </div>`;
  const left = 8 - toxic - hunger;
  const bars = `<div class="tsv-life" aria-hidden="true">${Array.from({length:8}, (_,i) =>
    `<i class="tsv-${i < left ? 'kept' : i < 8 - toxic ? 'hungry' : 'gassed'}"></i>`).join('')}</div>`;
  const result = facts(['第 5 步 · 毒气', delta(toxic)], ['第 6 步 · 水粮', cafe ? gain('免交') : delta(hunger)], ['剩余生命', gain(left + ' 血')]);
  const avoid = helipad ? '停机坪免毒气伤害' : mask ? '防毒面具免毒气伤害' : '毒气扣 3 血';
  const why = cafe ? (mask ? '餐厅免交水粮，防毒面具免毒气伤害。两项同时生效，保住 8 血。' :
    '餐厅免交水粮，但挡不住毒气。再带上防毒面具试试。') :
    `${avoid}，${hunger ? '少交 ' + hunger + ' 种水粮再扣 ' + hunger + ' 血' : '水粮交齐不扣血'}，剩 ${left} 血。`;
  return panel('第 4 轮 · 初始 8 血', '各房间均在毒区，功能正常', places + gear + bars + result, why);
}

function rescue({item}) {
  const saved = item === 'pill';
  const choices = options([['skip','不用道具'],['boost','肾上腺素'],['pill','1 张药片']], item, '第 7 步使用道具');
  const flow = chain([
    ['第 5 步 · 毒气', '2 → 0 血', '第 6 步交齐水粮', 'shade'],
    ['第 7 步 · 道具', saved ? '0 → 2 血' : '仍为 0 血', saved ? '药片立即生效' : item === 'boost' ? '下轮才生效' : '没有回血', saved ? 'mint' : 'shade'],
    ['第 8 步 · 检查', saved ? '存活' : '成为暗影', saved ? '保留 2 血' : '交出所有道具', saved ? 'mint' : 'shade']
  ]);
  const why = saved ? '药片在死亡检查前回复 2 血。出生战斗结束就检查生死，没有这次用药机会。' :
    item === 'boost' ? '肾上腺素下轮才生效，救不了本轮的 0 血。改用药片试试。' :
    '第 5 步扣到 0 血，还能在第 7 步自救。不回血，第 8 步就会变成暗影。';
  return panel('第 3 轮 · 剩 2 血', '选第 7 步使用的道具', choices + flow, why);
}

function shadowMove({at}) {
  const start = at === 'B701', second = !start && at !== 'B602';
  const canCross = at === 'B503';
  const heading = '暗影 · 保留原速度 2';
  const moves = start ? button('B602', '第 1 步 · 上楼到 B602', false) :
    options([['B601','B601 酒窖'],['B503','B503 垃圾场'],['B603','B603']], at, '第 2 步落点');
  const flow = chain([
    ['下轮出发', 'B701', '停尸间', 'shade'],
    ['第 1 步', start ? '待移动' : 'B602', '沿楼梯上楼', start ? 'waiting' : 'shade'],
    ['第 2 步', second ? at : '待移动', second ? (canCross ? '无楼梯上楼' : '同层移动') : '可直接跨层', second ? 'shade' : 'waiting']
  ]);
  const why = start ? '成为暗影后没有武力和负重。遗物送进停尸间前，存活的入殓师每轮可随机取 1 张。' :
    !second ? 'B503 在 B602 正上方。暗影能在上下相接的房间直接跨层，不用找楼梯。' :
    canCross ? '暗影能直接穿楼层到 B503，但不能抽卡。暗影免疫激光、火箭筒和毒气，也不用交水粮。' :
    '暗影可以同层移动，也能穿过上下相接的楼板。改去 B503 试试。';
  return panel(heading, start ? '从 B701 停尸间出发' : '选第 2 步的落点', moves + flow +
    '<div class="tsv-note">暗影不计入房间人数，不参战，不能抽卡、使用房间功能或投毒气票。</div>', why);
}

function feeding({living, shadows}) {
  const controls = `<div class="tsv-pair">
    ${button('living', '02 号存活玩家' + (living === 2 ? ' · 同房' : ' · 加入'), living === 2)}
    ${button('shadows', '04 号暗影' + (shadows === 2 ? ' · 同房' : ' · 加入'), shadows === 2)}
  </div>`;
  const scores = `<div class="tsv-pair">
    ${drain('存活玩家 · 剩余生命', [['01',8],['02',7]], -shadows, living)}
    ${drain('暗影 · 累计吸血', [['03',1],['04',0]], living, shadows)}
  </div>`;
  const why = shadows === 1 ? `03 号之前已吸 1 点，加上本轮 ${living} 点，累计 ${living + 1} 点，达到复活条件。` :
    living === 1 ? '01 号被两名暗影各吸 1 血。03 号累计 2 点达标，04 号只有 1 点，还差 1 点。' :
    '每名暗影各吸 2 点，两名暗影都达标。全场实际被吸走 4 血，暗影使者回 1 血。';
  return panel('第 3 步 · B107 吸血', '切换同房玩家，分别累计吸血量', controls + scores, why);
}

function rebirth({blood}) {
  const revived = blood >= 2;
  const optionsHTML = options([['one','累计 1 点'],['two','累计 2 点'],['three','累计 3 点']],
    ['','one','two','three'][blood], '累计吸血量');
  const flow = chain([
    ['第 3 轮 · 第 3 步', 'B107 吸血', `累计 ${blood} 点`, 'shade'],
    ['第 3 轮 · 第 8 步', revived ? '原地复活' : '仍是暗影', revived ? `恢复 ${blood} 血，累计清零` : '保留累计 1 点', revived ? 'mint' : 'shade'],
    ['第 4 轮行动', revived ? '必须离开 B107' : '继续寻找目标', revived ? '免毒气、免交水粮' : '同房才可吸血', revived ? 'mint' : 'shade']
  ]);
  const why = revived ? `第 3 轮末复活，恢复 ${blood} 血。仅第 4 轮免毒气和水粮，战斗照常扣血。` :
    '还差 1 点。累计吸血至少 2 点，就在当轮第 8 步复活。';
  return panel('03 号 · 第 3 轮末', '最后在 B107 吸血', optionsHTML + flow +
    '<div class="tsv-note">复活时的生命等于累计吸血量，最高 10 血。即使是末轮，也先复活再排名。</div>', why);
}

const activities = {
  tie:activity({floor:'B1'}, ballot, (s, key) => { s.floor = key; },
    s => s.floor === 'B5' ? null : ['B5', '把最后一票改投 B5，看并列结果']),
  rounds:activity({round:2, skill:'none'}, chemist, (s, key) => {
    if (key.startsWith('round-')) s.round = Number(key.slice(6));
    else s.skill = key;
    if (s.round === 1 && s.skill === 'less') s.skill = 'none';
  }, s => s.round !== 4 ? ['round-4', '换到第 4 轮，看基础伤害'] :
    s.skill === 'none' ? ['plus', '提高新毒区伤害'] : s.skill === 'plus' ? ['less', '改为给 B301 减伤'] : null),
  rooms:activity({detox:''}, control, (s, key) => { s.detox = s.detox === key ? '' : key; },
    s => s.detox === 'B404' ? null : ['B404', '在控制室为 B404 解毒']),
  supplies:activity({site:'normal', water:false, food:false, mask:false}, protection, (s, key) => {
    if (['normal','helipad','cafe'].includes(key)) s.site = key;
    else if (key === 'mask' || s.site !== 'cafe') s[key] = !s[key];
  }, s => s.site === 'normal' && !s.food && !s.water && !s.mask ? ['water', '交 1 水，看少交粮食的代价'] :
    s.site !== 'cafe' ? ['cafe', '改去 B204 餐厅，免交水粮'] : !s.mask ? ['mask', '再带防毒面具，免去毒气伤害'] : null),
  rescue:activity({item:'skip'}, rescue, (s, key) => { s.item = key; },
    s => s.item === 'skip' ? ['boost', '试试用肾上腺素自救'] : s.item === 'boost' ? ['pill', '改用药片，看第 8 步结果'] : null),
  movement:activity({at:'B701'}, shadowMove, (s, key) => { s.at = key; },
    s => s.at === 'B701' ? ['B602', '先沿楼梯进入 B602'] : s.at !== 'B503' ? ['B503', '再穿楼板上到 B503'] : null),
  drain:activity({living:1, shadows:1}, feeding, (s, key) => { s[key] = 3 - s[key]; },
    s => s.shadows === 1 ? ['shadows', '让第二名暗影加入同房'] : s.living === 1 ? ['living', '再加一名存活玩家'] : null),
  revival:activity({blood:1}, rebirth, (s, key) => { s.blood = {one:1,two:2,three:3}[key]; },
    s => s.blood === 1 ? ['two', '累计 2 点，达到复活条件'] : s.blood === 2 ? ['three', '累计 3 点，比较复活后的生命'] : null)
};

export const gasLesson = {
  id:'hazards', title:'毒气与水粮', group:'生存', chapters:['7.7','11','12'],
  intro:'第 5 步，新旧毒区都按当前轮次扣血。第 2 轮起，第 6 步要交 1 水和 1 粮，每少交一种扣 1 血。暗影和上轮复活者免两项。',
  cases:[
    example('tie', '并列投票', '第 2 轮 · 9 张普通票', '无防护时的毒气伤害', votes(),
      '最高票楼层永久有毒，不能再投。B1 和 B3 并列最高，当轮就和旧毒区 B7 一起扣血。'),
    example('rounds', '逐轮伤害', '每轮毒气扣血', '不论楼层何时中毒', rounds(),
      '化学家可让所有新毒区多扣 2 血，或让一间旧毒房少扣 2 血，最低扣 0，只影响本轮。'),
    example('rooms', '房间例外', '大仓库与控制室', '每格显示毒气扣血', `<div class="tsv-pair">${rooms(3)}${rooms(4)}</div>`,
      'B4 和 B5 都中毒，B501 才扣血。控制室能立即为一间旧毒房永久解毒，同层其他房间仍有毒。'),
    example('supplies', '水粮减免', '第 4 轮 · 从 8 血起算', '各房间均在毒区，功能正常', supplies(),
      '停机坪和防毒面具都能防毒，餐厅免交水粮。带面具进餐厅，两项都免。')
  ]
};

function chain(nodes) {
  return `<div class="tsv-chain">${nodes.map(([when, what, detail, tone]) =>
    `<div class="tsv-node tsv-${tone}"><span>${when}</span><strong>${what}</strong><span>${detail}</span></div>`
  ).join('')}</div>`;
}

function drain(side, rows, change, count=rows.length) {
  return `<div class="tsv-drain"><strong>${side}</strong>${rows.map(([seat, start], index) =>
    `<div><span>${seat} 号</span>${index >= count ? '<span class="tsv-away">未同房</span>' :
      `<b>${start} → ${start + change}</b>${change < 0 ? delta(-change) : gain('+' + change)}`}</div>`
  ).join('')}</div>`;
}

export const shadowLesson = {
  id:'shadows', title:'暗影与复活', group:'生存', chapters:['8.2','13'],
  intro:'常规结算到第 8 步仍为 0 血才变成暗影。每个暗影向同房的存活玩家各吸 1 血，累计至少 2 点，当轮第 8 步在最后一次吸血的房间复活。',
  cases:[
    example('rescue', '零血自救', '第 3 轮 · 剩 2 血', '第 5 步中毒扣 2 血，第 6 步交齐水粮',
      table('第 7 步使用道具的结果', ['第 7 步用道具', '当前生命', '第 8 步检查'], [
        ['用 1 张药片', gain('0 → 2'), gain('存活')],
        ['不用道具', '<b class="tsv-loss">0</b>', '成为暗影'],
        ['只用肾上腺素', '<b class="tsv-loss">0</b>', '成为暗影']
      ]) + '<div class="tsv-note">肾上腺素要到下轮才生效，救不了本轮的 0 血。</div>',
      '常规结算第 7 步还能用药救回。出生战斗一结束就检查生死，没有这次用药机会。'),
    example('movement', '暗影行动', '成为暗影 · 保留原速度 2', '遗物进停尸间，入殓师可先取 1 张',
      chain([
        ['下轮出发', 'B701', '停尸间', 'shade'],
        ['第 1 步', 'B602', '沿楼梯上楼', 'shade'],
        ['第 2 步', 'B503', '无楼梯也能上楼', 'shade']
      ]) + '<div class="tsv-note">没有武力和负重，不计入房间人数，也不参战。不能抽卡、用房间功能或投毒气票。</div>',
      '暗影能在上下相接的房间直接跨层，免疫激光、火箭筒和毒气，也不用交水粮。'),
    example('drain', '同房吸血', '第 3 步 · B107 吸血', '两名存活玩家和两名暗影同房',
      `<div class="tsv-pair">${drain('存活玩家 · 剩余生命', [['01',8],['02',7]], -2)}${drain('暗影 · 累计吸血', [['03',1],['04',0]], 2)}</div>
       <div class="tsv-note">每名暗影分别吸两人各 1 点。03 号上轮已有 1 点，这轮再吸 2 点，累计 3 点。</div>`,
      '两名暗影都达到复活条件。暗影使者免疫吸血，本轮全场被吸走 4 血也只回 1 血。'),
    example('revival', '复活保护', '03 号 · 累计吸血 3 点', '第 3 轮最后在 B107 吸血',
      chain([
        ['第 3 轮 · 第 3 步', 'B107 吸血', '累计 3 点', 'shade'],
        ['第 3 轮 · 第 8 步', '原地复活', '恢复 3 血，累计清零', 'mint'],
        ['第 4 轮行动', '离开 B107 去 B106', '免毒气、免交水粮', 'mint']
      ]) + '<div class="tsv-note">即使 B106 有毒又没带水粮，03 号也不会因此扣血。战斗照常扣血，第 5 轮起保护结束。</div>',
      '复活时的生命等于累计吸血量，最高 10 血。末轮也先复活，再判断胜负和排名。')
  ]
};
