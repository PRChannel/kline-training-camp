/* K线训练营 · 结算复盘引擎
 *
 * 依据四本经典著作的量价原则，对「本局已揭示的这段行情」和「玩家的操作」
 * 做诊断，输出最多 3 条有针对性的建议。每条建议都带本局的具体数字，
 * 不是泛泛的书摘。
 *
 * 依赖：纯函数，不碰 DOM。浏览器里挂到 window.Coach，Node 里可 require。
 *
 * bar 格式：[开, 收, 高, 低, 量]
 */
(function(root){
"use strict";

/* ---------- 书籍 ---------- */
var BOOKS = {
  vpa:   {name:"《量价分析》",         who:"安娜·库林"},
  onil:  {name:"《笑傲股市》",         who:"欧奈尔"},
  liv:   {name:"《股票大作手回忆录》", who:"利弗莫尔"},
  nison: {name:"《日本蜡烛图技术》",   who:"尼森"}
};

/* 书摘精华：结算页「书摘」面板用 */
var ESSENCE = [
  {key:"vpa", rules:[
    "成交量验证价格。没有量能确认的价格运动是可疑的。",
    "努力与结果：成交量是「努力」，价格变动是「结果」。高量却窄幅＝搅动（高位派发／低位吸筹）；低量却宽幅＝真空走势，难以持续。",
    "四种基本组合：价涨量增＝确认；价涨量缩＝预警；价跌量增＝供给增加；价跌量缩＝抛压衰竭。",
    "高潮成交量：2~3 倍均量的巨量往往预示主导力量衰竭，而不是加速。",
    "测试：高潮之后的回测，量能应明显低于前一次，否则趋势没走完。",
    "弹簧与上冲：低量跌破支撑又快速收复＝看涨陷阱；低量突破阻力又快速跌回＝看跌陷阱。",
    "常见错误：忽视位置（高位放量和低位放量含义相反）、看绝对量而不是相对量、忽视收盘位置。"
  ]},
  {key:"onil", rules:[
    "突破时成交量至少比均量高 40%~50%，理想是 1 倍以上。",
    "买入后亏损 7%~8% 无条件止损，从买入价算起。",
    "绝不向下摊平亏损。",
    "基底形成期成交量枯竭是健康的；基底内下跌日放量是负面信号。",
    "高位「量能翻腾」（巨量但价格不涨）是机构派发的警告。"
  ]},
  {key:"liv", rules:[
    "市场只有一个方向：对的方向。顺势，不要跟市场争论。",
    "买入后立刻浮亏说明你在犯错，三天之内没有改善就抛掉。",
    "绝不平摊亏损。",
    "赚大钱靠的是坐着不动，而不是频繁交易。",
    "耐心等待「关键点」，等市场证实你的判断再进场。",
    "真正重大的趋势不会在一天或一周内结束。"
  ]},
  {key:"nison", rules:[
    "反转形态需要量能确认：底部看涨反转的成交量应高于之前的看跌K线。",
    "量比＝当日量 ÷ 20日均量：>2.0 极重要，1.5~2.0 显著，<0.8 则信号降级。",
    "锤子线要放量才是真底，缩量锤子不可靠。",
    "吞没形态需要量增确认，否则极易变成假突破。",
    "位置决定含义：同样的形态，在趋势末端和震荡区意义完全不同。",
    "十字星配高量＝多空激战，等下一根K线给答案。"
  ]}
];

/* ---------- 工具 ---------- */
function avgBefore(a, idx, k){
  var s = 0, c = 0;
  for(var q = Math.max(0, idx-k); q < idx; q++){ s += a[q]; c++; }
  return c ? s/c : 0;
}
function sgn(n){ return (n >= 0 ? "+" : "") + n.toFixed(1); }

/* 蜡烛图形态（尼森）：实体小、影线长 */
function isHammer(b){                      // 锤子线：长下影、小实体、几乎无上影
  var r = b[2] - b[3]; if(r <= 0) return false;
  var body = Math.abs(b[1] - b[0]);
  return body <= r*0.35 && (b[3] - Math.min(b[0], b[1])) >= r*0.5 &&
         (b[2] - Math.max(b[0], b[1])) <= r*0.2;
}
function isShooting(b){                    // 流星线：长上影、小实体、几乎无下影
  var r = b[2] - b[3]; if(r <= 0) return false;
  var body = Math.abs(b[1] - b[0]);
  return body <= r*0.35 && (b[2] - Math.max(b[0], b[1])) >= r*0.5 &&
         (b[3] - Math.min(b[0], b[1])) <= r*0.2;
}
function isDoji(b){                        // 十字星：开收盘几乎相同
  var r = b[2] - b[3];
  return r > 0 && Math.abs(b[1] - b[0]) <= r*0.1;
}

/* ---------- 主分析 ----------
 * ctx: {bars, pre, step, trades:[{i,t,p,f}]}
 *   bars  完整关卡（150 根），只用前 pre+step 根
 *   trades  玩家操作，i 是 bar 下标，t 是 "B"/"S"，f=1 表示结算时被动平仓
 */
function analyze(ctx){
  var bars = ctx.bars, PRE = ctx.pre, step = ctx.step, trades = ctx.trades || [];
  var n = PRE + step, i, b;
  if(step < 1 || n > bars.length) return null;

  /* 逐根的量能 / 振幅 / 收盘位置 / 方向 */
  var vol = [], rng = [], cpos = [], dir = [], relV = [], relR = [];
  for(i = 0; i < n; i++){
    b = bars[i];
    vol.push(b[4]);
    rng.push(Math.max(1e-9, b[2] - b[3]));
    cpos.push(b[2] > b[3] ? (b[1] - b[3])/(b[2] - b[3]) : 0.5);
    dir.push(b[1] >= b[0] ? 1 : -1);
  }
  for(i = 0; i < n; i++){
    var av = avgBefore(vol, i, 20), ar = avgBefore(rng, i, 20);
    relV.push(av > 0 ? vol[i]/av : 1);      // 相对量能
    relR.push(ar > 0 ? rng[i]/ar : 1);      // 相对振幅
  }

  /* 这一段的整体特征 */
  var s0 = PRE - 1, s1 = n - 1;
  var startP = bars[s0][1], endP = bars[s1][1];
  var segRet = (endP/startP - 1)*100;
  var hi = -Infinity, lo = Infinity;
  for(i = s0; i <= s1; i++){ hi = Math.max(hi, bars[i][2]); lo = Math.min(lo, bars[i][3]); }

  var upV = 0, upN = 0, dnV = 0, dnN = 0;
  for(i = PRE; i <= s1; i++){
    if(bars[i][1] >= bars[i-1][1]){ upV += vol[i]; upN++; }
    else { dnV += vol[i]; dnN++; }
  }
  var avgUp = upN ? upV/upN : 0, avgDn = dnN ? dnV/dnN : 0;
  var volRatio = (avgDn > 0 && avgUp > 0) ? avgUp/avgDn : 1;

  /* 努力与结果异常（库林给的判定框架） */
  var an = {churn:0, vacuum:0, hiddenSell:0, hiddenBuy:0, bull:0, bear:0};
  var climax = [];
  for(i = PRE; i <= s1; i++){
    var hv = relV[i] >= 1.5, uhv = relV[i] >= 2.0, low = relV[i] < 0.75;
    var wide = relR[i] >= 1.5, narrow = relR[i] < 0.75;
    if(hv && narrow) an.churn++;                                   // 高努力小结果
    if(low && wide) an.vacuum++;                                   // 低努力大结果
    if(hv && wide && dir[i] > 0 && cpos[i] <= 0.3) an.hiddenSell++; // 阳线收弱
    if(hv && wide && dir[i] < 0 && cpos[i] >= 0.7) an.hiddenBuy++;  // 阴线收强
    if(hv && wide && dir[i] > 0 && cpos[i] >= 0.7) an.bull++;
    if(hv && wide && dir[i] < 0 && cpos[i] <= 0.3) an.bear++;
    if(uhv) climax.push({i:i, relV:relV[i], up:dir[i] > 0, cpos:cpos[i]});
  }

  /* 玩家操作 → 持仓区间 */
  var segs = [], cur = null;
  for(i = 0; i < trades.length; i++){
    var t = trades[i];
    if(t.t === "B"){ cur = {bi:t.i, bp:t.p}; }
    else if(t.t === "S" && cur){ cur.si = t.i; cur.sp = t.p; cur.forced = !!t.f; segs.push(cur); cur = null; }
  }
  if(cur){ cur.si = s1; cur.sp = endP; cur.forced = true; segs.push(cur); }

  var nBuy = 0, nSell = 0, heldDays = 0;
  trades.forEach(function(x){ if(x.t === "B") nBuy++; else if(!x.f) nSell++; });
  segs.forEach(function(s){
    s.dB = s.bi - PRE + 1; s.dS = s.si - PRE + 1;
    s.days = Math.max(1, s.dS - Math.max(s.dB, 1) + 1);   // 持有天数不超过已走过的天数
    s.ret = (s.sp/s.bp - 1)*100;
    s.relV = relV[s.bi];
    s.posPct = hi > lo ? (s.bp - lo)/(hi - lo) : 0.5;
    s.preTrend = (s.bp/startP - 1)*100;          // 买入前这段已经涨跌了多少
    var mn = Infinity;
    for(var q = s.bi; q <= s.si; q++) mn = Math.min(mn, bars[q][3]);
    s.maxDD = (mn/s.bp - 1)*100;                 // 持有期最大浮亏
    s.afterRet = (s.si < s1) ? (endP/s.sp - 1)*100 : null;  // 卖出后还涨了多少
    heldDays += s.days;
  });
  var realTrades = nBuy + nSell;
  heldDays = Math.min(step, heldDays);
  var flatDays = Math.max(0, step - heldDays);

  /* ---------- 候选建议 ---------- */
  var items = [];
  function add(score, book, title, diag, rule, next){
    items.push({score:score, book:book, title:title, diag:diag, rule:rule, next:next});
  }

  segs.forEach(function(s){
    /* 止损纪律 */
    if(s.maxDD <= -8 && s.ret < 0 && s.days >= 4){
      add(95, "onil", "浮亏超过 8% 却没有止损",
        "第 " + s.dB + " 天买入后，最深浮亏到 " + sgn(s.maxDD) + "%，共持有 " + s.days +
        " 天，最后以 " + sgn(s.ret) + "% 结束这一笔。",
        "欧奈尔：买入后亏损 7%~8% 就必须卖出，没有例外。真正的好买点，几乎不会让你浮亏超过 8%。",
        "买入前先定止损位。浮亏到 8% 当天就走，别等它自己回来。");
    }
    /* 高位缩量追高 */
    if(s.posPct >= 0.75 && s.relV < 1.0){
      add(88, "vpa", "在高位缩量时追了进去",
        "第 " + s.dB + " 天买入时，价格已在这段行情的高位区（区间 " + Math.round(s.posPct*100) +
        "% 分位），当日量能只有 20 日均量的 " + s.relV.toFixed(2) + " 倍。",
        "成交量验证价格：没有量能确认的上涨是可疑的。欧奈尔也要求突破时量能至少高出均量 40%~50%。",
        "高位要买，必须先看到放量（1.4 倍以上）。量能跟不上，宁可错过。");
    }
    /* 低量买入且亏钱 */
    if(s.relV < 0.9 && s.posPct < 0.75 && s.ret < 0 && s.preTrend > -6){
      add(76, "vpa", "买点没有量能确认",
        "第 " + s.dB + " 天买入时量能只有均量的 " + s.relV.toFixed(2) +
        " 倍，这一笔最终 " + sgn(s.ret) + "%。",
        "量价分析：成交量是唯一的领先指标。价格告诉你发生了什么，成交量告诉你为什么。",
        "进场前先看量柱——量能没起来就动手，等于在替别人抬轿。");
    }
    /* 下跌途中接飞刀 */
    if(s.preTrend <= -6 && s.relV < 1.0 && s.ret < 0){
      add(84, "liv", "在下跌途中接了飞刀",
        "第 " + s.dB + " 天买入时，这段行情已经跌了 " + Math.abs(s.preTrend).toFixed(1) +
        "%，量能却只有均量的 " + s.relV.toFixed(2) + " 倍。",
        "利弗莫尔：不要跟市场争论。在最小阻力线转向之前，逆势进场就是站在错误的一侧。",
        "想抄底，至少等放量止跌（长下影配放量）或底部抬高再动手。");
    }
    /* 卖飞 */
    if(!s.forced && s.afterRet !== null && s.afterRet >= 8){
      add(85, "liv", "卖得太早，把利润扔了",
        "第 " + s.dS + " 天卖出后，这只票又涨了 " + s.afterRet.toFixed(1) + "%，一直涨到结算。",
        "利弗莫尔：赚大钱靠的是坐着不动，而不是频繁交易。趋势没被破坏就不要下车。",
        "用趋势决定卖点——跌破关键支撑或出现放量滞涨再走，别被盘中波动吓跑。");
    }
    /* 做对了：放量低位买入 */
    if(s.relV >= 1.4 && s.posPct <= 0.6 && s.ret > 0){
      add(70, "onil", "这一笔买得很标准",
        "第 " + s.dB + " 天放量买入（量能 " + s.relV.toFixed(2) + " 倍），位置在区间 " +
        Math.round(s.posPct*100) + "% 分位，最终 " + sgn(s.ret) + "%。",
        "欧奈尔：关键点上的放量，是机构真实需求的展示。",
        "保持这个习惯——放量、位置不高、拿得住。");
    }
  });

  /* 过度交易 */
  if(realTrades >= Math.max(6, Math.round(step/4))){
    add(80, "liv", "操作太频繁",
      step + " 天里你来回操作了 " + realTrades + " 次，平均每 " + (step/realTrades).toFixed(1) +
      " 天就换一次手。",
      "利弗莫尔：交易不是每天都要做的事，它需要理由。每天都必须买进卖出的投机者，是在替别人打基础。",
      "只在出现明确信号时出手，其余时间拿着不动。");
  }
  /* 踏空 */
  if(flatDays >= step*0.5 && segRet >= 5){
    add(78, "liv", "空仓踏空了一段行情",
      "你有 " + flatDays + " 天是空仓的，而这段行情整体涨了 " + segRet.toFixed(1) + "%。",
      "利弗莫尔：耐心等待是对的，但一旦市场证实了你的判断，就要果断进场。空等和瞎动一样浪费机会。",
      "看到放量启动的信号就别再犹豫。错了再砍，成本远低于错过一段行情。");
  }
  /* 空仓躲过下跌 */
  if(flatDays >= step*0.5 && segRet <= -3){
    add(75, "liv", "空仓躲过了一段下跌",
      "你有 " + flatDays + " 天是空仓的，而这段行情整体跌了 " + Math.abs(segRet).toFixed(1) + "%。",
      "利弗莫尔：市场只有一个方向，不是多头也不是空头，而是对的方向。看不懂就不做，这也是一种操作。",
      "保持这份克制——现金也是仓位。");
  }
  /* 拿得住（只在上涨行情里才算「拿住趋势」） */
  if(segs.length === 1 && segs[0].forced && segs[0].days >= step*0.8 &&
     segs[0].ret > 0 && segRet > 0){
    add(72, "liv", "你拿住了整段趋势",
      "从第 " + segs[0].dB + " 天买入一直拿到结算，共 " + segs[0].days + " 天，" +
      sgn(segs[0].ret) + "%。",
      "利弗莫尔：真正的利润来自坐着不动，让市场自己把行情走完。",
      "这是最难学的一课，继续保持。");
  }

  /* 市场层面：量价配合 */
  if(segRet >= 3 && volRatio <= 0.85){
    add(74, "vpa", "这段是缩量上涨",
      "行情涨了 " + segRet.toFixed(1) + "%，但上涨日的均量只有下跌日的 " + volRatio.toFixed(2) + " 倍。",
      "量价分析：价涨量缩是最可靠的反转预警之一。追高的人越来越少，上涨正在失去动力。",
      "遇到这种结构别追高，等回调到支撑位再看。");
  }
  /* 买入高潮 */
  var bc = climax.filter(function(c){ return c.up && c.cpos <= 0.4; });
  if(bc.length){
    add(73, "vpa", "出现了买入高潮",
      "第 " + (bc[0].i - PRE + 1) + " 天放出 " + bc[0].relV.toFixed(1) +
      " 倍巨量，却冲高回落收在低位。",
      "量价分析：买入高潮是狂热的买盘被知情卖方接走，需求就此耗尽，往往是顶部信号。",
      "高位出现巨量长上影，先减仓再说，别在那天追进去。");
  }
  /* 卖出高潮 */
  var sc = climax.filter(function(c){ return !c.up && c.cpos >= 0.6; });
  if(sc.length){
    add(69, "vpa", "出现了卖出高潮",
      "第 " + (sc[0].i - PRE + 1) + " 天放出 " + sc[0].relV.toFixed(1) +
      " 倍巨量，盘中大跌却收在高位。",
      "量价分析：恐慌性抛售被知情买方吸收，供给耗尽，底部正在形成。",
      "低位巨量长下影往往是机会，但要先等回测确认——回测时量能必须明显缩小。");
  }
  /* 搅动 */
  if(an.churn >= 3){
    add(66, "vpa", "多次出现「高量窄幅」的搅动",
      "这段里有 " + an.churn + " 天是巨量却几乎没涨没跌。",
      "量价分析：高努力却只有小结果，说明大量买盘被等量的卖盘吸收——高位是派发，低位是吸筹。",
      "遇到这种K线先看位置：高位放量滞涨要警惕，低位放量抗跌可留意。");
  }

  /* 蜡烛图形态 + 量能确认（尼森：没有量能确认的形态要降级） */
  var hammer = [], star = [], doji = [];
  for(i = Math.max(PRE, s0 + 6); i <= s1; i++){
    if(relV[i] < 1.5) continue;
    var prior = (bars[i][1]/bars[i-6][1] - 1)*100;
    var pat = {i:i, relV:relV[i], prior:prior};
    if(isHammer(bars[i]) && prior <= -5) hammer.push(pat);
    else if(isShooting(bars[i]) && prior >= 5) star.push(pat);
    else if(isDoji(bars[i])) doji.push(pat);
  }
  if(hammer.length){
    var hm = hammer[0];
    add(71, "nison", "低位出现放量锤子线",
      "第 " + (hm.i - PRE + 1) + " 天收出长下影的锤子线，量能是均量的 " + hm.relV.toFixed(2) +
      " 倍，此前 6 天已跌 " + Math.abs(hm.prior).toFixed(1) + "%。",
      "尼森：底部锤子线必须放量才是真底——下影线得是真实的买盘承接，而不是没人交易造成的。",
      "这是较强的反转信号，但仍要等下一根收阳确认，别抢在确认之前。");
  }
  if(star.length){
    var st = star[0];
    add(70, "nison", "高位出现放量流星线",
      "第 " + (st.i - PRE + 1) + " 天冲高回落收出流星线，量能是均量的 " + st.relV.toFixed(2) +
      " 倍，此前 6 天已涨 " + st.prior.toFixed(1) + "%。",
      "尼森：高位长上影配放量，说明卖方在高位积极拒绝更高的价格，是顶部警告。",
      "高位出现这种形态先减仓，等回落到支撑再看。");
  }
  if(doji.length && !hammer.length && !star.length){
    var dj = doji[0];
    add(62, "nison", "出现放量十字星",
      "第 " + (dj.i - PRE + 1) + " 天收出十字星，量能是均量的 " + dj.relV.toFixed(2) + " 倍。",
      "尼森：十字星配高量，是多空激烈交战、巨大努力却没有结果——通常预示一次重要转折。",
      "十字星本身不给方向，等下一根K线给答案再动手。");
  }

  /* 兜底：一条都没触发时，至少把这段行情的量价特征讲清楚 */
  if(!items.length){
    var pct = Math.abs(segRet).toFixed(1), vr = volRatio.toFixed(2);
    if(segRet >= 3){
      if(volRatio >= 1.15){
        add(40, "vpa", "这段是放量上涨",
          "行情涨了 " + pct + "%，上涨日的均量是下跌日的 " + vr + " 倍。",
          "量价分析：价涨量增说明需求在增加，买方愿意在更高的价格接手，上涨趋势是真实的。",
          "顺势行情里最好的操作往往是不动——回调缩量就让它回调，别急着下车。");
      } else {
        add(40, "vpa", "这段是缩量上涨",
          "行情涨了 " + pct + "%，但上涨日的均量只有下跌日的 " + vr + " 倍。",
          "量价分析：价涨量缩说明追高的人在减少，上涨正在失去动力。",
          "缩量上涨别追高，等回调到支撑位、量能重新放出来再看。");
      }
    } else if(segRet <= -3){
      if(volRatio <= 0.85){
        add(40, "vpa", "这段是放量下跌",
          "行情跌了 " + pct + "%，下跌日的均量是上涨日的 " + (1/volRatio).toFixed(2) + " 倍。",
          "量价分析：价跌量增说明供给在增加，卖方很激进，下跌趋势得到确认。",
          "下跌趋势里别急着抄底，等抛压衰竭（缩量）再考虑。");
      } else {
        add(40, "vpa", "这段是缩量下跌",
          "行情跌了 " + pct + "%，但下跌日的均量只有上涨日的 " + (1/volRatio).toFixed(2) + " 倍。",
          "量价分析：价跌量缩说明抛压在减弱，供给正在枯竭，这更像上涨趋势里的正常回调。",
          "缩量回调到支撑位往往是机会，但要等出现放量止跌的信号再确认。");
      }
    } else {
      add(40, "vpa", "这段是横盘震荡",
        "行情只波动了 " + pct + "%，上涨日均量是下跌日的 " + vr + " 倍，方向并不明确。",
        "量价分析：吸筹和派发在价格上是看不出来的，因为两个阶段价格都是横的——只有成交量能分辨。",
        "震荡区里少动手，等放量突破边界再跟进。");
    }
  }

  /* 去重（同一条建议只留分数最高的）并排序 */
  var best = {};
  items.forEach(function(it){
    var k = it.book + "|" + it.title;
    if(!best[k] || best[k].score < it.score) best[k] = it;
  });
  items = Object.keys(best).map(function(k){ return best[k]; })
                 .sort(function(a, b){ return b.score - a.score; })
                 .slice(0, 3);
  items.forEach(function(it){
    it.bookName = BOOKS[it.book].name;
    it.bookWho = BOOKS[it.book].who;
  });

  /* 这一段行情的量价结论 */
  var verdict;
  if(segRet >= 3){
    verdict = volRatio >= 1.15 ? "上涨放量，量价配合健康"
            : volRatio <= 0.85 ? "上涨缩量，需求在枯竭"
            : "上涨，量能平稳";
  } else if(segRet <= -3){
    verdict = volRatio <= 0.85 ? "下跌放量，供给在增加"
            : volRatio >= 1.15 ? "下跌缩量，抛压在衰竭"
            : "下跌，量能平稳";
  } else {
    verdict = "横盘震荡，方向不明";
  }

  return {
    market: {ret:segRet, volRatio:volRatio, hi:hi, lo:lo, verdict:verdict, an:an},
    stats:  {buys:nBuy, sells:nSell, realTrades:realTrades,
             heldDays:heldDays, flatDays:flatDays, segs:segs},
    items:  items
  };
}

var api = {analyze:analyze, BOOKS:BOOKS, ESSENCE:ESSENCE};
if(typeof module !== "undefined" && module.exports) module.exports = api;
else root.Coach = api;
})(typeof window !== "undefined" ? window : globalThis);
