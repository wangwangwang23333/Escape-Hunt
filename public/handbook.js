import {btn,esc,ext,icon} from './shared.js';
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
const common=[['3.2','职业技能'],['14.1','房间功能'],['15.1','道具用法'],['15.2','果汁点数'],
  ['9','战斗规则'],['11','毒气伤害'],['12','水粮扣血'],['16','伤害恢复']];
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
  const tabs='<div class="tabs">'+['现场使用','规则速查','回座与存档'].map((v,i)=>
    btn('guide',v,i===tab?'on':'','','data-id="'+i+'" aria-pressed="'+(tab===i)+'"')).join('')+'</div>';
  const all=btn('book','查看完整手册 · 支持搜索','secondary','book');
  const section=(title,headers,rows)=>'<section class="guide-block"><h3>'+title+'</h3>'+grid(title,headers,rows)+'</section>';
  if(tab===2)return tabs+section('回到原座',['情况','操作'],[
    ['原手机','使用原浏览器重新扫码。保留了登录凭证就能直接回到原座。'],
    ['换手机','在原手机查看六位回座码。用新设备选「找回原座」，选择座号并输入回座码。旧设备随即退出。'],
    ['没有回座码','选择原座并请求核验。把手机上的四位数字给房主看，由房主输入。人机和演示座不能认领。'],
    ['房主重开网页','在同一电脑、浏览器和地址打开「本机存档」。请保留网站数据，房主权限保存在这里。']
  ])+section('误操作与恢复',['情况','处理方式'],[
    ['点错一步','房主点「撤销」核对并回退，也能逐步重做。每次确认分别保存。回退后计时暂停，检查完再点「继续」。'],
    ['改选','撤销后再提交新操作会替换后续重做记录。座位的私人笔记与换机凭证不随对局回滚。'],
    ['返回大厅','增删成员、换座或开新局前可撤销。修改房间人数时要保留足够的座位。'],
    ['电脑重启','重新启动主持台，从存档打开原房间。计时暂停，未提交的选路、抽卡选择和笔记草稿可能丢失。']
  ]);
  if(tab===1)return tabs+links()+all+btn('map','查看九层通路图','secondary','map')+
    section('本局用语与判定',['项目','处理方式'],[
      ['果汁','手册中也称为酒。一轮能喝多瓶，逐瓶结算。饮品师可把多瓶给同一位存活玩家，也可每瓶先选三张不同的效果卡再随机抽一张。'],
      ['出生战斗','选择出生房后先公示战斗房间和生命变化。病毒携带者初始轮只叠加感染标记。'],
      ['预言家','每轮可预告多名其他存活玩家，合计一次。命中后下轮公开分配基因点。只有意见领袖能用职业技能排顺位和获得额外毒气票。'],
      ['慈善家','获赠者选择转移一点基因。因赠礼超重时，在下一轮自由阶段处理。'],
      ['排名','按手册依次比较存活状态、生命与武力，条件完全相同的玩家共享名次和积分。']
    ])+(phone?'':'<details class="rule-sources"><summary>在线参考资料</summary>'+ext('manual','仓库手册','book')+
    ext('questions','待确认清单','list')+ext('video','节目规则讲解','play')+'</details>');
  return tabs+(phone?roleCard(s):'')+all+links()+section('开局与行动',['阶段','操作'],[
    ['入座','手机连同一 Wi-Fi 扫码。电脑也可以点「在本机打开玩家页」。房主在「对局设置」中选 1～9 人，一名真人入座后可添加人机。保持房主页打开。'],
    ['本局职业','新房间默认按座位公开。发牌后可在大屏昵称下方查看职业。手机「公示」里点职业看技能，点昵称记笔记。房主可在「对局设置」改为「仅职业名单」或「不公开」。'],
    ['开局准备','默认 10 分钟。看技能，选红色出生房，分配 10 点基因。房主结算出生战斗后抽第 1 轮顺位卡。'],
    ['抽取顺位','每轮点一张牌背，翻开后锁定。人机最后抽，房主可替离线玩家代抽。全部抽完后开始讨论。'],
    ['自由讨论','默认 5 分钟。查看顺位和公开信息，完成交易并处理超重。收到交易请求可接受或拒绝，双方仅在接受后交换。人机约 3 秒后回复，只接受让自己提前的顺位。正式局有 9 人、6 轮。'],
    ['依次行动','默认每人 60 秒。点地图终点自动规划，也可点相邻房间逐步走。先手选几步再点终点，会从当前房间接着规划。核对路线和激光风险后确认。私家侦探可在移动前点「改用跟踪」。再用房间功能、抽卡、投票，点「我已完成」。暗影不投票。'],
    ['基因库','进入 201 或远程执行后，点列名可按属性排序。存入笔记会保留快照，仅补空白速度和负重。武力不含武器加成。'],
    ['操作室','先减再加，分完当前全部永久基因点。速度至少 1 点。武器战力、肾上腺素和次元口袋提供的临时效果不计入总点数。'],
    ['头像','入座时点昵称旁的头像，进房后点左上角头像。选「跟随座位」可恢复默认。'],
    ['头像状态','「感染」显示层数。「肾上腺素」表示本轮速度 10、生命保底 1。标有「下轮」时，从下一轮开始计算。'],
    ['装备','绳索在选路时自动生效。循环回收装置在移动后使用，每轮一次。回收会超重时无法拾取。'],
    ['抽卡','到达有物资的房间后打开背包。点选牌背，再点可取消。翻牌后结果保存，超重时先处理背包。']
  ])+section('八步结算',['步骤','处理方式'],[
    ['1～5','依次结算房间、战斗、暗影、火箭筒和毒气。手术详情只通知当事人。点战斗或毒气地图放大，手机上的「我」标出结算时的位置。'],
    ['6 · 水粮','第 2 轮起自动勾选背包里的一水一粮。确认后上交，手动取消可保留。每缺一项扣 1 生命。房主可按背包为未确认者代交。'],
    ['7 · 道具','核对本轮生命值和道具预选。每片药恢复 2 点，临时降到 0 仍能用药。肾上腺素下轮生效。没有要用的道具也请确认。'],
    ['7 · 果汁','使用者逐瓶投骰，投屏展示点数与效果。人机由房主代投，每瓶公示后由房主继续。'],
    ['8 · 生死','此时仍为 0 血才成为暗影。存活的入殓师每轮先随机取至多 1 张遗物，剩下的全进 B701 停尸间，每次最多抽 3 张。'],
    ['末轮排名','判死后，存活者每根金条补 1 血，最多补到 10 血。按生命排名，同血比较武力。金魔方积分按名次发放。'],
    ['结算回放','每一步显示全员当时的生命和本步增减。点「公示」看最新血量，展开回合记录中的任一步可复查。回看不会重复扣血。']
  ])+section('手机常用功能',['入口','功能'],[
    ['地图','绿点只在自己的手机上标记当前位置。点房间查看功能、抽卡上限、初始物资和通路。可用道具名查找房间。左右滑动或点底栏切换页面。放大地图后可拖动查看。'],
    ['技能','点头像选人，按楼层或房号选房。点「完整技能」查原文。用过的技能可在这里核对本轮结果。'],
    ['轮到我','轮到你时，支持振动的手机会在页面打开时短振一次。地图和笔记上方也有返回行动的提示。'],
    ['地图复盘','整局结束后在最终排名点「地图复盘」。选轮次和座号查看路线与操作。点同一房间可轮换玩家，也可直接点下方座号。'],
    ['公示','查看顺位、生命、毒气和结算。大屏按公示血量排列，暗影列在存活者之后。看「顺位」确认行动先后。排名不影响结算。'],
    ['笔记','点公示名单或笔记中的头像，再点名字或左右箭头切人。可输入线索或标注「可信」「存疑」。笔记随座位保存。'],
    ['逐轮对比','开局后可按人估计血量、战斗力、速度和负重。点轮次可补记。清空代表未知，0 会保留。对比表列出相邻两轮的差值，公示血量与推测分开。']
  ]);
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
export function chapters(book,key='',query=''){
  const {hit,render}=matcher(query);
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
    '<input type="search" maxlength="70" id="find-rule" autocomplete="off" aria-label="搜索完整手册" placeholder="搜索房号、技能、道具">'+
    btn('book','目录','rule-back')+'</div>';
  return bar+(key?'':'<div class="rule-index">'+links()+'<small>共 '+book.length+' 章 · 游戏中的果汁对应手册里的酒</small></div>')+
    '<div class="rule-content">'+chapters(book,key)+'</div>';
}
export function searchBook(book,el){
  const query=el.value.trim(),panel=el.closest('dialog');
  const index=panel.querySelector('.rule-index');
  if(index)index.hidden=!!query;
  panel.querySelector('.rule-content').innerHTML=chapters(book,query?'':panel.dataset.section||'',query);
  panel.scrollTop=0;
}
