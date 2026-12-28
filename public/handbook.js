import {btn,esc,icon} from './shared.js';
import {skillCard} from './skill-card.js';
import {advice} from './role-advice.js';

// Both the on-screen guide and the uploaded rulebook use the same table markup.
// The full value of each cell stays in the DOM at every screen width.
function grid(label,columns,rows,render=esc){
  const attrs=' class="rule-table cols-'+columns.length+'" aria-label="'+esc(label)+'"';
  const head=columns.map(title=>'<th scope="col">'+render(title)+'</th>').join('');
  const body=rows.map(row=>'<tr>'+row.map((value,i)=>i===0?
    '<th scope="row">'+render(value)+'</th>':
    '<td data-key="'+esc(columns[i])+'">'+render(value)+'</td>').join('')+'</tr>').join('');
  return '<table'+attrs+'><thead><tr>'+head+'</tr></thead><tbody>'+body+'</tbody></table>';
}
// Room inventories use short display names. Only the first column of §15.1
// identifies an item; a full-text search for 水 or 刀 would find unrelated rows.
export const itemLabel=word=>word==='酒'?'果汁':word==='粮'?'粮食':word;
export function itemEntries(book){
  const sections=book.flatMap(ch=>ch.sections);
  const table=key=>sections.find(s=>s.key===key)?.body.find(b=>b.columns);
  const items=table('15.1'),dice=table('15.2'),entries=new Map();
  for(const row of items?.rows||[]){
    const label=itemLabel(row[0]);
    const title=label===row[0]?label:label+'（'+row[0]+'）';
    let html=grid('15.1 道具表',items.columns,[[title,...row.slice(1)]]);
    if(label==='果汁'&&dice)html+='<h3>15.2 果汁点数</h3>'+grid('15.2 果汁点数',dice.columns,dice.rows);
    entries.set(label,html);
  }
  return entries;
}

const common=[['3.2','职业技能'],['14.1','房间功能'],['15.1','道具用法'],['15.2','果汁点数'],
  ['9','战斗规则'],['11','毒气伤害'],['12','水粮扣血'],['16','伤害恢复'],
  ['8','八步结算'],['10','背包负重'],['13','暗影复活'],['17','终局排名']];
function links(){
  return '<div class="rule-quick">'+common.map(([key,name])=>btn('book',name,'rule-link','','data-id="'+key+'"')).join('')+'</div>';
}

// Only the joined seat can supply a role. Host, projection and manual
// counters receive the same handbook without a personal recommendation.
export function roleCard(s,popup=false){
  if(!s?.guided||!s.me||s.me==='host'||s.me==='screen'||s.phase==='lobby')return '';
  const me=s.players?.find(p=>p.id===s.me);
  if(!me||me.seat!==s.sheet?.seat||!Object.hasOwn(advice,s.sheet.job))return '';
  const {job,shadow}=s.sheet, tips=advice[job];
  const rows=[['开局',tips.start],['行动',tips.turn],['留意',tips.watch]];
  if(shadow)rows.unshift(['暗影','职业技能暂时停用。可直接跨层，试着去有人补给的房间吸取生命。']);
  const lines='<dl class="tips-list">'+rows.map(([label,text])=>
    '<div><dt>'+label+'</dt><dd>'+esc(text)+'</dd></div>').join('')+'</dl>';
  return '<details class="role-tips"><summary>'+icon('skill')+'<strong>'+(popup?'':esc(job)+' · ')+'玩法建议</strong>'+icon('down')+'</summary>'+lines+'</details>';
}
export function openingTips(s,prior,description) {
  if(prior?.phase!=='lobby'||prior.me!==s.me||prior.code!==s.code||
     s.phase!=='talk'||s.round!==1||!s.checks?.openingPending||s.sheet?.ready||!description)return '';
  const tips=roleCard(s,true);
  if(!tips)return '';
  return skillCard(s.sheet.job,description,{opening:true})+tips+
    btn('build','选出生地与加点','primary tips-ok','map');
}
export function guide(tab=0,phone=false,s=null){
  const tabs='<div class="tabs guide-tabs" role="group" aria-label="说明书分类">'+['现场使用','规则速查','回座与存档'].map((v,i)=>
    btn('guide',v,i===tab?'on':'','','data-id="'+i+'" aria-pressed="'+(tab===i)+'"')).join('')+'</div>';
  const all=btn('book','搜索完整手册','secondary','book');
  const section=(title,headers,rows,open=true)=>'<details class="guide-block"'+(open?' open':'')+'><summary>'+
    title+icon('down')+'</summary>'+grid(title,headers,rows)+'</details>';
  if(tab===2)return tabs+section('回到原座',['情况','操作'],[
    ['原手机','用原浏览器重新扫码。若未自动回座，点「找回原座」。'],
    ['换手机','在原手机查看六位回座码。新手机点「找回原座」，选座并输入回座码。旧设备随即退出。'],
    ['无回座码','选原座，申请房主核验。向房主当面出示四位核验码。人机和演示座不能认领。'],
    ['房主重连','在原电脑用同一浏览器打开原地址，点「本机存档」。请保留浏览器的网站数据。']
  ])+section('撤销与恢复',['情况','处理方式'],[
    ['点错一步','房主点「撤销」逐步回退，也可「重做」。回退后计时暂停，核对后点「继续」。'],
    ['改选','撤销后若改选并提交，原操作就不能重做了。笔记和回座码不受影响。'],
    ['返回大厅','误回大厅时先点「撤销」。增删成员、换座或开新局后无法恢复原局。'],
    ['电脑重启','重启主持台，从存档打开原房间。计时暂停，未提交的路线、抽卡选择和笔记草稿可能丢失。']
  ]);
  if(tab===1)return tabs+links()+all+btn('map','查看九层通路图','secondary','map')+
    section('常见判定',['项目','处理方式'],[
      ['战斗','最高战力并列者都免战斗伤害。最高者中有人持枪时，战力落后的无枪者扣最高战力值，其他落后者扣差值。'],
      ['果汁','普通玩家可自饮多瓶，逐瓶投骰。饮品师每轮给每人最多 1 瓶，可选自己。每瓶可选三张不同的效果卡，再随机抽一张。'],
      ['金条','金库和垃圾场不能用。在其他抽卡房花 1 根可查看全部牌面，额外挑 1 张非金条道具。末轮存活时每根补 1 血，剩余金条不加分。'],
      ['出生战斗','同房先战斗，公布战斗房间和生命变化。出生战斗不感染，首轮移动后只叠标记，第 2 轮起造成感染伤害。'],
      ['预言家','整局 3 人次，每轮可一次预告多人，每选 1 人用掉 1 个名额。若你存活，每命中 1 人回 1 血、得 2 点基因。'],
      ['慈善家','自己行动时或全员完成后，从背包送出 1 张牌。对方选 1 点基因，结算开始时转给你。'],
      ['漏送补偿','存活时漏送过，可在之后的回合抽完顺位后申请补送。暗影期间不计。对方选好基因后，由房主确认。整局限一次，不占本轮次数。'],
      ['排名','存活者优先，先比血量，再比武力。暗影比生前武力。全员暗影时只比上一轮血量。']
    ]);
  const settling=['playback','rations','items','dice','review','ended'].includes(s?.phase);
  return tabs+(phone?roleCard(s):'')+links()+all+section('开局与行动',['阶段','操作'],[
    ['本局职业','默认使用「推荐配置」，发牌后按座位公开。手机「公示」点职业看技能，点昵称记笔记。房主可调整公开范围。'],
    ['开局准备','默认 10 分钟。看技能、选红色出生房、分配 10 点基因。速度至少留 1 点，随后结算出生战斗。'],
    ['抽取顺位','每轮点一张牌背，翻开后锁定。人机最后抽，房主可替离线玩家代抽。'],
    ...(s?.plaza?[
      ['语音广场','点地面移动，靠近后点「收听」或「开麦」。三个房间都能多人进入，屋内可锁门，进出会关麦。'],
      ['行动后等候厅','行动时语音暂停。投票并结束行动后，可在下方等候厅与其他已投票并结束行动的玩家交流。']
    ]:[]),
    ...(s?.autoAdvance?[['自动推进','全员确认后继续。必选操作超时只提醒，房主可暂停。']]:[]),
    s?.skipDiscussion?['行动准备','本局跳过讨论和交易。按提示分配奖励、处理超重，意见领袖确认顺位。']:
      ['自由讨论','可送道具、互换水粮或顺位，双方同意才生效。'+(s?.autoAdvance?'全员点「结束讨论」或时间到后进入行动。':'默认 5 分钟。超重须在行动前处理。')],
    ['依次行动','默认每人 60 秒。点终点选路，确认前检查是否经过激光室。私家侦探须在移动前跟踪。'],
    ['结束行动','确认路线后，用房间功能、抽卡、投毒气票，再点「我已完成」。暗影不用投票。']
  ],!settling)+section('八步结算',['步骤','处理方式'],[
    ['1 · 房间','手术室开放且恰好有两名存活玩家时，各回 4 血并免战。手术详情只通知当事人。'],
    ['2 · 战斗','同房比战力，最高者免伤。点地图放大，找「我」查看自己的位置。'],
    ['3 · 暗影','每个暗影从同房每名可吸血的玩家身上吸 1 血。吸血量可跨轮累计。'],
    ['4 · 轰炸','火箭筒命中房间内的存活玩家各扣 4 血，发射者也可能受伤。'],
    ['5 · 毒气','新旧毒区都按当前轮次扣血。六轮基础伤害依次为 1、2、2、3、3、4。点地图可放大。'],
    ['6 · 水粮','第 2 轮起交 1 水和 1 粮，每缺一项扣 1 血。停在开放的餐厅可免交。每人的上交和免交情况都会公示。'],
    ['7 · 道具','药片每张回 2 血，降到 0 仍能用。果汁逐瓶投骰。肾上腺素下轮才生效，末轮使用无效。不用道具也要确认。'],
    ['8 · 生死','仍为 0 血的玩家成为暗影。随后累计吸血至少 2 点的暗影原地复活，生命等于累计值，最多 10 血。复活后累计清零。'],
    ['复活保护','若对局继续，下一轮必须离开复活房间，免毒气、免交水粮。'],
    ['遗物','存活的入殓师每轮先随机取至多 1 张遗物，其余进入 B701 停尸间，每次最多抽 3 张。'],
    ['末轮排名','末轮也先复活再排名。存活者每根金条补 1 血，上限 10。按血量排名，同血比武力。金魔方积分按名次发放。'],
    ['回放','在「公示」看最新血量，展开回合记录可查每一步的变化。回看不影响结果。']
  ],settling)+section('房间与物资',['项目','操作'],[
    ['抽卡','抵达后可查看库存。点牌选中，再点取消。每轮只能抽一次，翻牌后不能补抽。弃牌混入本房牌堆。'],
    ['202 停机坪','剩余空投任选一份。遗落物品可额外逐件选取，不能超重。'],
    ['基因库','停在 201 或由黑客远程使用，三项属性各 +1。点属性可排序，存入笔记不会覆盖已有的速度和负重推测。'],
    ['操作室','先减后加，分完现有永久基因点，速度至少留 1 点。武器、肾上腺素和次元口袋不增加可分点数。'],
    ['装备','绳索选路时自动生效。回收装置移动后可用一次，抽到的牌若装不下仍消耗本轮机会。']
  ],false)+section('手机与大屏',['入口','功能'],[
    ['入座','扫码或输入房间号，按提示输入密码。大屏模式只展示公示，不占座位。'],
    ['头像','入座前点昵称旁的头像，进房后点左上角头像。选「跟随座位」恢复默认。'],
    ['状态','「感染」标注层数。「肾上腺素」表示本轮速度 10、生命保底 1。标有「下轮」则从下轮开始。'],
    ['地图','绿点标出当前位置。点房间查功能和通路，点物资标签看道具说明。可搜道具名，也可放大拖动。'],
    ['技能','点头像选人，按楼层或房号选房。点「完整技能」查原文。用过的技能可核对本轮结果。'],
    ['轮到我','手机会提醒你行动。查看地图或笔记时，点顶部「轮到你」即可返回。'],
    ['公示','大屏按血量排列，暗影排在存活者之后。行动先后看「顺位」。'],
    ['笔记','点公示里的昵称记线索，点名字或箭头切换玩家。笔记随座位保存。'],
    ['逐轮对比','按人记录血量、战斗力、速度和负重，比较相邻两轮的变化。没把握的数值留空。'],
    ['地图复盘','终局点「地图复盘」，选轮次和座号查看路线。点同一房间可轮换玩家。']
  ],false);
}

// Only parse the headings, lists, text blocks and pipe tables used in manual.txt.
// Uploaded text is escaped as data. Images resolve to the local interactive map.
const cells=line=>line.slice(1,-1).split('|').map(v=>v.trim().replaceAll('`',''));
function blocks(lines){
  const out=[];
  for(let i=0;i<lines.length;){
    const line=lines[i++].trim();
    if(!line||line==='---')continue;
    if(line.startsWith('|')&&/^\|[-: |]+\|$/.test(lines[i]?.trim())){
      const columns=cells(line),rows=[];i++;
      while(lines[i]?.trim().startsWith('|'))rows.push(cells(lines[i++].trim()));
      out.push({columns,rows});continue;
    }
    if(line.startsWith('```')){
      const rows=[];
      while(i<lines.length&&!lines[i].startsWith('```'))rows.push(lines[i++]);
      i++;out.push({tag:'pre',text:rows.join('\n')});continue;
    }
    if(line.startsWith('![')){out.push({tag:'map',text:'九层通路图'});continue}
    const bullet=line.match(/^(-|\d+\.) (.*)$/);
    if(bullet){
      const tag=bullet[1]==='-'?'ul':'ol';
      if(out.at(-1)?.tag!==tag)out.push({tag,items:[]});
      out.at(-1).items.push(bullet[2]);continue;
    }
    out.push({tag:'p',text:line});
  }
  return out;
}
export function readManual(text){
  return text.replace(/\r/g,'').split(/^## /m).slice(1).map(chapter=>{
    const [title,...lines]=chapter.trim().split('\n');
    const sections=lines.join('\n').split(/^### /m).map((part,i)=>{
      const data=part.trim().split('\n');
      const heading=i?data.shift():'';
      return {heading,key:heading.split(' ')[0],body:blocks(data)};
    }).filter(sec=>sec.heading||sec.body.length);
    return {title,key:title.split('.')[0],sections};
  });
}
function matcher(query){
  const words=query.split(/(果汁|酒)/).map(word=>word==='果汁'||word==='酒'?'(?:果汁|酒)':
    word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('');
  // A ground-floor room such as 101 is distinct from B101 and B201.
  const code=/^B?\d{3}$/i.test(query);
  const pattern=code?'\\b'+words+'\\b':words;
  const test=new RegExp(pattern,'i'),split=new RegExp('('+pattern+')','ig');
  return {
    hit:v=>!!query&&test.test(v),
    render:v=>!query?esc(v):v.split(split).map((part,i)=>i%2?'<mark>'+esc(part)+'</mark>':esc(part)).join('')
  };
}
// Keep earlier search terms working while showing only the names in the handbook.
const aliases=new Map([['调酒师','饮品师'],['武器专家','雇佣兵'],['霸道总裁','富豪'],['暗影猎人','暗影使者']]);
export function chapters(book,key='',query=''){
  const {hit,render}=matcher(aliases.get(query)||query);
  const inline=v=>v.split('`').map((part,i)=>i%2?'<strong>'+render(part)+'</strong>':render(part)).join('');
  const open=key||query?' open':'';
  let count=0;
  const html=book.map(ch=>{
    if(key&&ch.key!==key.split('.')[0])return '';
    const chapterHit=hit(ch.title);
    const inner=ch.sections.map(sec=>{
      if(key.includes('.')&&sec.key!==key)return '';
      const full=!query||chapterHit||hit(sec.heading);
      const content=sec.body.map(block=>{
        if(block.columns){
          const rows=full||block.columns.some(hit)?block.rows:block.rows.filter(row=>row.some(hit));
          return rows.length?grid(sec.heading,block.columns,rows,render):'';
        }
        if(block.tag==='map')return full||hit(block.text)?btn('map','查看九层通路图','secondary','map'):'';
        if(block.items)return full||block.items.some(hit)?'<'+block.tag+'>'+block.items.map(v=>'<li>'+inline(v)+'</li>').join('')+'</'+block.tag+'>':'';
        return full||hit(block.text)?'<'+block.tag+'>'+inline(block.text)+'</'+block.tag+'>':'';
      }).join('');
      if(!content)return '';
      return '<section>'+(sec.heading?'<h3>'+render(sec.heading)+(sec.key==='15.2'?' · 果汁':'')+'</h3>':'')+content+'</section>';
    }).join('');
    if(!inner)return '';
    count++;
    return '<details class="rule" data-chapter="'+esc(ch.key)+'"'+open+'><summary>'+render(ch.title)+'</summary>'+inner+'</details>';
  }).join('');
  const line=query?'<p class="rule-status" role="status">'+(count?'找到 '+count+' 个相关章节':'没有找到相关规则，试试房号、职业名或道具名。')+'</p>':'';
  return line+html;
}
export function handbook(book,key=''){
  const bar='<div class="rule-bar">'+btn('guide','说明','rule-back','','data-id="0"')+
    '<input type="search" maxlength="70" id="find-rule" autocomplete="off" aria-label="搜索完整手册" placeholder="搜职业、房号、道具">'+
    btn('book','目录','rule-back')+'</div>';
  return bar+(key?'':'<div class="rule-index">'+links()+'<small>手册中的「酒」即果汁</small></div>')+
    '<div class="rule-content">'+chapters(book,key)+'</div>';
}
export function searchBook(book,el){
  const query=el.value.trim(),panel=el.closest('dialog');
  const index=panel.querySelector('.rule-index');
  if(index)index.hidden=!!query;
  panel.querySelector('.rule-content').innerHTML=chapters(book,query?'':panel.dataset.section||'',query);
  panel.scrollTop=0;
}
