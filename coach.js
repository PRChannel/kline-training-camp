/* K线训练营 · 结算复盘引擎
 *
 * 依据七本经典著作的量价与趋势原则，对「本局已揭示的这段行情」和「玩家的操作」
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
  vpa:     {name:"《量价分析》",         who:"安娜·库林"},
  onil:    {name:"《笑傲股市》",         who:"欧奈尔"},
  liv:     {name:"《股票大作手回忆录》", who:"利弗莫尔"},
  nison:   {name:"《日本蜡烛图技术》",   who:"尼森"},
  murphy:  {name:"《期货市场技术分析》", who:"约翰·墨菲"},
  turtle:  {name:"《海龟交易法则》",     who:"柯蒂斯·费思"},
  wyckoff: {name:"《威科夫操盘法》",     who:"孟洪涛"}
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
  {key:"murphy", rules:[
    "趋势是你的朋友。均线多头排列（MA5>MA10>MA20）且价格在均线上方，才是顺势做多的环境。",
    "均线空头排列时买入，等于站在趋势的对立面——反弹只是下跌途中的喘息。",
    "20 日均线是中期趋势的分水岭：收盘有效跌破，意味着中期趋势转弱。",
    "阻力位一旦被放量突破，往往转化为新的支撑位；反之支撑跌破后变成新的阻力。",
    "跳空缺口代表市场情绪的突变：放量向上跳空是强势启动，放量向下跳空是破位信号。",
    "技术指标不是预测工具，而是对趋势的确认——MACD、RSI、KDJ、BOLL 都只在趋势明确时才可靠。",
    "常见错误：在震荡区里用趋势指标（均线会反复假信号），在趋势里用摆动指标（RSI/KDJ 会长期钝化）。"
  ]},
  {key:"wyckoff", rules:[
    "市场由大资金主导，价格是结果，成交量是原因——先看量，再看价。",
    "吸筹阶段：低位横盘，下跌缩量、上涨放量，供给逐渐枯竭；价格看不出所以然，只有量能能分辨。",
    "派发阶段：高位横盘，上涨缩量、下跌放量，需求逐渐枯竭；特征与吸筹镜像对称。",
    "弹簧（Spring）：缩量跌破支撑又迅速收复，是吸筹末期的洗盘，也是最可靠的买点之一。",
    "上冲（Upthrust）：缩量突破阻力又迅速跌回，是派发末期的诱多，往往是最后的逃命机会。",
    "回测必须缩量：如果回测支撑时量能比上一次还大，说明抛压未尽，趋势没走完。",
    "常见错误：把吸筹当派发（低位放量滞涨其实是好事）、在派发区把上冲当突破追进去。"
  ]},
  {key:"onil", rules:[
    "突破时成交量至少比均量高 40%~50%，理想是 1 倍以上。",
    "买入后亏损 7%~8% 无条件止损，从买入价算起。",
    "绝不向下摊平亏损。",
    "基底形成期成交量枯竭是健康的；基底内下跌日放量是负面信号。",
    "高位「量能翻腾」（巨量但价格不涨）是机构派发的警告。"
  ]},
  {key:"turtle", rules:[
    "止损位不按固定百分比定，而按波动率定：亏损超过 2 倍 ATR（真实波动幅度）就离场。",
    "ATR 是 14 日真实波幅的均值，衡量这只票「正常一天能晃多大」。波动大的票要给更宽的空间，波动小的票要收紧。",
    "固定 8% 止损的缺陷：对低波动股太松（早该走了），对高波动股太紧（正常回调就被洗出）。",
    "趋势跟踪的核心是「截断亏损，让利润奔跑」——止损由 ATR 决定，利润不设上限。",
    "常见错误：止损位设在自己「能承受」的幅度，而不是市场波动率决定的幅度。"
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

/* 简单移动平均：返回长度为 n 的数组，不足 k 根的位置用已有均值 */
function sma(a, n, k){
  var out = [];
  for(var i = 0; i < n; i++){
    var s = 0, c = 0;
    for(var q = Math.max(0, i-k+1); q <= i; q++){ s += a[q]; c++; }
    out.push(c ? s/c : 0);
  }
  return out;
}

/* ATR(14)：真实波动幅度的均值，海龟用它定止损宽度 */
function atr(bars, n, k){
  var tr = [];
  for(var i = 0; i < n; i++){
    var b = bars[i], pc = i > 0 ? bars[i-1][1] : b[0];
    tr.push(Math.max(b[2]-b[3], Math.abs(b[2]-pc), Math.abs(b[3]-pc)));
  }
  return sma(tr, n, k);
}

/* 涨跌停幅度（%）：主板 10，创业板/科创板 20，北交所 30 */
function limitPct(code){
  if(!code) return 10;
  if(/^bj/i.test(code)) return 30;
  if(/^sz30/i.test(code) || /^sh68/i.test(code)) return 20;
  return 10;
}

/* 前 k 根（不含当前）的最高价 / 最低价：用于识别支撑阻力与突破 */
function priorHigh(bars, idx, k){
  var m = -Infinity;
  for(var q = Math.max(0, idx-k); q < idx; q++) m = Math.max(m, bars[q][2]);
  return m === -Infinity ? null : m;
}
function priorLow(bars, idx, k){
  var m = Infinity;
  for(var q = Math.max(0, idx-k); q < idx; q++) m = Math.min(m, bars[q][3]);
  return m === Infinity ? null : m;
}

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

/* 威科夫形态：弹簧 / 上冲
 * 弹簧：缩量跌破前低（支撑），但收盘站回支撑之上 → 洗盘，看涨
 * 上冲：缩量突破前高（阻力），但收盘跌回阻力之下 → 诱多，看跌
 */
function isSpring(bars, k, relV){
  if(k < 21) return false;
  var pl = priorLow(bars, k, 20);
  if(pl === null) return false;
  return bars[k][3] < pl && bars[k][1] > pl && relV[k] < 0.9;
}
function isUpthrust(bars, k, relV){
  if(k < 21) return false;
  var ph = priorHigh(bars, k, 20);
  if(ph === null) return false;
  return bars[k][2] > ph && bars[k][1] < ph && relV[k] < 0.9;
}

/* ---------- 主分析 ----------
 * ctx: {bars, pre, step, trades:[{i,t,p,n,f}], code}
 *   bars  完整关卡（150 根），只用前 pre+step 根
 *   trades  玩家操作，i 是 bar 下标，t 是 "B"/"S"，n 是成交股数，
 *           f=1 表示结算时被动平仓。旧数据没有 n 时按「全仓进出」处理。
 *   code  股票代码（如 sh600528），用于判断涨跌停幅度；缺省按主板 10%
 */
function analyze(ctx){
  var bars = ctx.bars, PRE = ctx.pre, step = ctx.step, trades = ctx.trades || [];
  var n = PRE + step, i, b;
  if(step < 1 || n > bars.length) return null;

  /* 逐根的量能 / 振幅 / 收盘位置 / 方向 */
  var vol = [], rng = [], cpos = [], dir = [], relV = [], relR = [], cls = [];
  for(i = 0; i < n; i++){
    b = bars[i];
    vol.push(b[4]);
    rng.push(Math.max(1e-9, b[2] - b[3]));
    cpos.push(b[2] > b[3] ? (b[1] - b[3])/(b[2] - b[3]) : 0.5);
    dir.push(b[1] >= b[0] ? 1 : -1);
    cls.push(b[1]);
  }
  for(i = 0; i < n; i++){
    var av = avgBefore(vol, i, 20), ar = avgBefore(rng, i, 20);
    relV.push(av > 0 ? vol[i]/av : 1);      // 相对量能
    relR.push(ar > 0 ? rng[i]/ar : 1);      // 相对振幅
  }

  /* 趋势结构（墨菲）：均线排列、ATR、涨跌停 */
  var ma5 = sma(cls, n, 5), ma10 = sma(cls, n, 10), ma20 = sma(cls, n, 20);
  var at = atr(bars, n, 14);
  var lim = limitPct(ctx.code);
  function maAlign(k){                     // 1 多头排列 / -1 空头排列 / 0 缠绕
    if(k < 19) return 0;
    if(ma5[k] > ma10[k] && ma10[k] > ma20[k]) return 1;
    if(ma5[k] < ma10[k] && ma10[k] < ma20[k]) return -1;
    return 0;
  }
  /* 涨跌停：收盘价相对前收的涨幅触及限制，且收在当日极值附近 */
  var limitUp = [], limitDn = [];
  for(i = Math.max(1, PRE); i < n; i++){
    var pc = bars[i-1][1], chg = (bars[i][1]/pc - 1)*100;
    var th = lim * 0.98;                   // 留出四舍五入与复权误差
    if(chg >= th && cpos[i] >= 0.95) limitUp.push(i);
    else if(chg <= -th && cpos[i] <= 0.05) limitDn.push(i);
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
  var climax = [], churnIdx = -1;
  for(i = PRE; i <= s1; i++){
    var hv = relV[i] >= 1.5, uhv = relV[i] >= 2.0, low = relV[i] < 0.75;
    var wide = relR[i] >= 1.5, narrow = relR[i] < 0.75;
    if(hv && narrow){ an.churn++; if(churnIdx < 0) churnIdx = i; }  // 高努力小结果
    if(low && wide) an.vacuum++;                                   // 低努力大结果
    if(hv && wide && dir[i] > 0 && cpos[i] <= 0.3) an.hiddenSell++; // 阳线收弱
    if(hv && wide && dir[i] < 0 && cpos[i] >= 0.7) an.hiddenBuy++;  // 阴线收强
    if(hv && wide && dir[i] > 0 && cpos[i] >= 0.7) an.bull++;
    if(hv && wide && dir[i] < 0 && cpos[i] <= 0.3) an.bear++;
    if(uhv) climax.push({i:i, relV:relV[i], up:dir[i] > 0, cpos:cpos[i]});
  }

  /* 玩家操作 → 持仓区间。
     支持分批建仓 / 减仓：n 是本次成交股数（旧数据没有 n，按满仓进出处理）。
     一段 = 仓位从空变成有仓，到仓位回到空为止；中间可以有加仓（adds）和减仓（trims）。
     加仓 / 减仓都记下当时的持仓均价，用来判断是「摊平亏损」还是「顺势加码」。 */
  var segs = [], cur = null, pos = 0, nBuy = 0, nSell = 0;
  for(i = 0; i < trades.length; i++){
    var t = trades[i];
    var q = (t.n === undefined || t.n === null || !(t.n > 0)) ? null : t.n;
    if(t.t === "B"){
      nBuy++;
      if(pos <= 1e-9) cur = {bi:t.i, cost:0, sh:0, out:0, outSh:0, adds:[], trims:[],
                             forced:false, closed:false, si:t.i};
      if(!cur) continue;
      var bq = q === null ? 1 : q;
      var avgB = cur.sh > 0 ? cur.cost / cur.sh : null;
      cur.cost += bq * t.p; cur.sh += bq; pos += bq;
      if(avgB !== null){
        cur.adds.push({i:t.i, p:t.p, n:bq, avg:avgB, dd:(t.p/avgB - 1)*100,
                       dB:t.i - PRE + 1, relV:relV[t.i]});
      }
    } else if(t.t === "S"){
      if(!t.f) nSell++;
      if(!cur || pos <= 1e-9) continue;
      var sq = q === null ? pos : Math.min(q, pos);
      var avgNow = cur.sh > 0 ? cur.cost / cur.sh : t.p;
      cur.out += sq * t.p; cur.outSh += sq; pos -= sq;
      cur.si = t.i; cur.forced = !!t.f;
      if(pos > 1e-9){
        cur.trims.push({i:t.i, p:t.p, n:sq, avg:avgNow, dd:(t.p/avgNow - 1)*100,
                        dB:t.i - PRE + 1, left:pos});
      } else {
        cur.closed = true; segs.push(cur); cur = null; pos = 0;
      }
    }
  }
  if(cur){ cur.si = s1; cur.forced = true; segs.push(cur); cur = null; }   // 结算时还拿着 → 被动平仓

  var heldDays = 0;
  segs.forEach(function(s){
    var left = Math.max(0, s.sh - s.outSh);            // 到结算还没卖掉的股数
    var exitVal = s.out + left * endP;                 // 已卖出的钱 + 剩下按结算价估值
    s.left = left;
    s.bp = s.sh > 0 ? s.cost / s.sh : bars[s.bi][1];   // 买入均价
    s.sp = (s.outSh + left) > 0 ? exitVal / (s.outSh + left) : endP;   // 卖出均价
    s.dB = s.bi - PRE + 1; s.dS = s.si - PRE + 1;
    s.days = Math.max(1, s.dS - Math.max(s.dB, 1) + 1);   // 持有天数不超过已走过的天数
    s.ret = s.cost > 0 ? (exitVal / s.cost - 1) * 100 : 0;  // 这一段的总盈亏比例
    s.relV = relV[s.bi];
    s.posPct = hi > lo ? (s.bp - lo)/(hi - lo) : 0.5;
    s.preTrend = (s.bp/startP - 1)*100;          // 买入前这段已经涨跌了多少
    var mn = Infinity; s.ddDay = s.bi;
    for(var q2 = s.bi; q2 <= s.si; q2++){
      if(bars[q2][3] < mn){ mn = bars[q2][3]; s.ddDay = q2; }
    }
    s.maxDD = (mn/s.bp - 1)*100;                 // 持有期最大浮亏
    s.afterRet = (s.si < s1) ? (endP/s.sp - 1)*100 : null;  // 卖出后还涨了多少
    /* 趋势结构：买入时的均线排列、ATR 止损位、是否突破前高、是否跌破 MA20 */
    s.align = maAlign(s.bi);
    s.atr = at[s.bi];
    s.atrStop = s.atr > 0 ? (2*s.atr/s.bp)*100 : null;      // 海龟 2 倍 ATR 止损幅度
    s.brokeMa20 = false; s.brokeMa20Day = -1; s.brokeMa20Idx = -1;
    for(var q = s.bi + 1; q <= s.si; q++){
      if(bars[q][1] < ma20[q] && bars[q-1][1] >= ma20[q-1]){
        s.brokeMa20 = true; s.brokeMa20Day = q - PRE + 1; s.brokeMa20Idx = q;
      }
    }
    var ph = priorHigh(bars, s.bi, 20);
    s.breakout = ph !== null && bars[s.bi][1] > ph;         // 买入当天突破前 20 日高点
    s.buyLimitUp = limitUp.indexOf(s.bi) >= 0;
    s.sellLimitDn = limitDn.indexOf(s.si) >= 0 && !s.forced;
    heldDays += s.days;
  });
  var realTrades = nBuy + nSell;                 // 操作次数（含分批）
  var roundTrips = segs.length * 2;              // 完整进出算两次，分批不重复计数
  heldDays = Math.min(step, heldDays);
  var flatDays = Math.max(0, step - heldDays);

  /* ---------- 候选建议 ---------- */
  var items = [];
  /* opt: {at, tag, side, good}
   *   at    这条结论对应的 K 线下标（null = 讲的是整段行情，图上不标）
   *   tag   图上标注的短标签（2~5 字）
   *   side  标注放在K线上方("up")还是下方("down")
   *   good  true = 这条是正面反馈（绿色），否则是问题（黄色） */
  function add(score, book, title, diag, rule, next, opt){
    var it = {score:score, book:book, title:title, diag:diag, rule:rule, next:next,
              at:null, tag:"", side:"up", good:false};
    if(opt){
      if(opt.at !== undefined && opt.at !== null) it.at = opt.at;
      it.tag = opt.tag || "";
      it.side = opt.side || "up";
      it.good = !!opt.good;
    }
    items.push(it);
  }

  segs.forEach(function(s){
    /* 止损纪律：欧奈尔固定 8% 与海龟 2 倍 ATR 取更紧的那个，
     * 两条规则说的是同一件事（该止损没止损），合并成一条避免占掉两个名额 */
    var hasAtr = s.atrStop !== null && s.atrStop > 0;
    var stopPct = hasAtr ? Math.min(8, s.atrStop) : 8;      // 实际应执行的止损幅度
    if(s.maxDD <= -stopPct && s.ret < 0 && s.days >= 4){
      var turtleTighter = hasAtr && s.atrStop < 8;
      var head = "第 " + s.dB + " 天买入后，最深浮亏到 " + sgn(s.maxDD) + "%，共持有 " +
                 s.days + " 天，最后以 " + sgn(s.ret) + "% 结束这一笔。";
      if(turtleTighter){
        add(95, "turtle", "浮亏击穿止损位却没有止损",
          head + "买入时 ATR(14) 为 " + s.atr.toFixed(2) + "，按海龟规则止损位在 " +
          sgn(-s.atrStop) + "%，比欧奈尔的固定 8% 更早该走。",
          "海龟交易法则：亏损超过 2 倍 ATR 就离场。固定 8% 的缺陷是对低波动股太松——" +
          "这只票正常波动只有 " + s.atrStop.toFixed(1) + "%，跌到 8% 时早已是趋势破位，不是正常回调。",
          "止损位按波动率定，不按「能承受多少」定。这只票浮亏到 " + s.atrStop.toFixed(1) + "% 就该走。", {at:s.ddDay, tag:"未止损", side:"down"});
      } else {
        add(95, "onil", "浮亏超过 8% 却没有止损",
          head + (hasAtr ? "买入时 ATR(14) 为 " + s.atr.toFixed(2) + "，2 倍 ATR 对应 " +
                   sgn(-s.atrStop) + "%，这只票波动偏大。" : ""),
          "欧奈尔：买入后亏损 7%~8% 就必须卖出，没有例外。真正的好买点，几乎不会让你浮亏超过 8%。" +
          (hasAtr ? "海龟会把这只票的止损放宽到 " + s.atrStop.toFixed(1) + "%，因为它波动大——但 8% 依然是硬底线。" : ""),
          hasAtr ? "波动大的票可以按 2 倍 ATR 放宽到 " + s.atrStop.toFixed(1) + "%，但别超过 8%。买入前先把这个数字定下来。"
                  : "买入前先定止损位。浮亏到 8% 当天就走，别等它自己回来。", {at:s.ddDay, tag:"未止损", side:"down"});
      }
    }
    /* 高位缩量追高 */
    if(s.posPct >= 0.75 && s.relV < 1.0){
      add(88, "vpa", "在高位缩量时追了进去",
        "第 " + s.dB + " 天买入时，价格已在这段行情的高位区（区间 " + Math.round(s.posPct*100) +
        "% 分位），当日量能只有 20 日均量的 " + s.relV.toFixed(2) + " 倍。",
        "成交量验证价格：没有量能确认的上涨是可疑的。欧奈尔也要求突破时量能至少高出均量 40%~50%。",
        "高位要买，必须先看到放量（1.4 倍以上）。量能跟不上，宁可错过。", {at:s.bi, tag:"追高", side:"up"});
    }
    /* 低量买入且亏钱 */
    if(s.relV < 0.9 && s.posPct < 0.75 && s.ret < 0 && s.preTrend > -6){
      add(76, "vpa", "买点没有量能确认",
        "第 " + s.dB + " 天买入时量能只有均量的 " + s.relV.toFixed(2) +
        " 倍，这一笔最终 " + sgn(s.ret) + "%。",
        "量价分析：成交量是唯一的领先指标。价格告诉你发生了什么，成交量告诉你为什么。",
        "进场前先看量柱——量能没起来就动手，等于在替别人抬轿。", {at:s.bi, tag:"无量买", side:"down"});
    }
    /* 下跌途中接飞刀 */
    if(s.preTrend <= -6 && s.relV < 1.0 && s.ret < 0){
      add(84, "liv", "在下跌途中接了飞刀",
        "第 " + s.dB + " 天买入时，这段行情已经跌了 " + Math.abs(s.preTrend).toFixed(1) +
        "%，量能却只有均量的 " + s.relV.toFixed(2) + " 倍。",
        "利弗莫尔：不要跟市场争论。在最小阻力线转向之前，逆势进场就是站在错误的一侧。",
        "想抄底，至少等放量止跌（长下影配放量）或底部抬高再动手。", {at:s.bi, tag:"接飞刀", side:"down"});
    }
    /* 卖飞 */
    if(!s.forced && s.afterRet !== null && s.afterRet >= 8){
      add(85, "liv", "卖得太早，把利润扔了",
        "第 " + s.dS + " 天卖出后，这只票又涨了 " + s.afterRet.toFixed(1) + "%，一直涨到结算。",
        "利弗莫尔：赚大钱靠的是坐着不动，而不是频繁交易。趋势没被破坏就不要下车。",
        "用趋势决定卖点——跌破关键支撑或出现放量滞涨再走，别被盘中波动吓跑。", {at:s.si, tag:"卖飞", side:"up"});
    }
    /* 做对了：放量低位买入 */
    if(s.relV >= 1.4 && s.posPct <= 0.6 && s.ret > 0){
      add(70, "onil", "这一笔买得很标准",
        "第 " + s.dB + " 天放量买入（量能 " + s.relV.toFixed(2) + " 倍），位置在区间 " +
        Math.round(s.posPct*100) + "% 分位，最终 " + sgn(s.ret) + "%。",
        "欧奈尔：关键点上的放量，是机构真实需求的展示。",
        "保持这个习惯——放量、位置不高、拿得住。", {at:s.bi, tag:"买得好", side:"down", good:true});
    }

    /* ---- 墨菲：趋势结构 ---- */
    /* 空头排列里买入 */
    if(s.align === -1 && s.ret < 0){
      add(83, "murphy", "在均线空头排列时买入",
        "第 " + s.dB + " 天买入时，MA5 < MA10 < MA20 呈空头排列，价格在 MA20（" +
        ma20[s.bi].toFixed(2) + "）下方，这一笔最终 " + sgn(s.ret) + "%。",
        "墨菲：趋势是你的朋友。均线空头排列说明中期趋势向下，此时买入是在跟趋势对抗，反弹往往只是下跌途中的喘息。",
        "等 MA5 上穿 MA10、且价格站上 MA20 之后再考虑。趋势没转向前，抄底的成功率很低。", {at:s.bi, tag:"空头排列", side:"down"});
    }
    /* 跌破 MA20 却没走 */
    if(s.brokeMa20 && s.si - (s.brokeMa20Day + PRE - 1) >= 3 && s.ret < 0){
      add(81, "murphy", "跌破 20 日均线后没有离场",
        "第 " + s.brokeMa20Day + " 天收盘跌破 MA20，你又持有到第 " + s.dS + " 天，" +
        "这一笔最终 " + sgn(s.ret) + "%。",
        "墨菲：20 日均线是中期趋势的分水岭。收盘有效跌破，意味着中期趋势已经转弱。",
        "把 MA20 当作持仓的纪律线：跌破就先减仓，别等它跌透再决定。", {at:s.brokeMa20Idx, tag:"破MA20", side:"down"});
    }
    /* 做对了：顺势放量突破前高 */
    if(s.breakout && s.relV >= 1.3 && s.ret > 0){
      add(73, "murphy", "顺势放量突破前高",
        "第 " + s.dB + " 天放量（" + s.relV.toFixed(2) + " 倍）突破前 20 日高点，且均线呈" +
        (s.align === 1 ? "多头排列" : "上行态势") + "，最终 " + sgn(s.ret) + "%。",
        "墨菲：阻力位一旦被放量突破，往往转化为新的支撑。欧奈尔的「关键点」说的也是同一件事。",
        "这是教科书式的买点。突破后回踩不破前高，就是加码或继续持有的信号。", {at:s.bi, tag:"突破前高", side:"up", good:true});
    }

    /* ---- 威科夫：弹簧与上冲 ---- */
    /* 买入后遇到上冲（诱多） */
    if(s.bi > 0 && isUpthrust(bars, s.bi, relV)){
      add(79, "wyckoff", "买入时正好撞上「上冲」",
        "第 " + s.dB + " 天缩量突破前高又迅速跌回，是典型的上冲（诱多）。这一笔最终 " + sgn(s.ret) + "%。",
        "威科夫：缩量突破阻力又快速跌回，是派发末期的诱多——大资金借突破的假象把货倒给追高的人。",
        "突破要验证：真突破必须放量且站稳。缩量突破、第二天就跌回，是假突破，别追。", {at:s.bi, tag:"上冲", side:"up"});
    }

    /* ---- A股特有：涨跌停 ---- */
    if(s.buyLimitUp){
      add(77, "murphy", "在涨停板上买入",
        "第 " + s.dB + " 天该股涨停（+" + lim + "% 限制），收在当日最高价。",
        "涨停板封死时，真实交易里你很可能排不上单——买不进。游戏里能成交，但实盘不行。",
        "别在涨停板上追。等它开板或次日回调，量价结构看得更清楚再决定。", {at:s.bi, tag:"涨停买", side:"up"});
    }
    if(s.sellLimitDn){
      add(80, "murphy", "在跌停板上卖出",
        "第 " + s.dS + " 天该股跌停（-" + lim + "% 限制），收在当日最低价。",
        "跌停板封死时，真实交易里你很可能卖不掉——只能挂单排队。游戏里能成交，但实盘不行。",
        "这就是为什么要提前设止损：等跌到封板再想跑，往往已经跑不掉了。", {at:s.si, tag:"跌停卖", side:"down"});
    }

    /* ---- 仓位管理：分批加仓 / 减仓 ---- */
    if(s.adds.length){
      /* 浮亏时加仓 = 向下摊平，两本书都明令禁止 */
      var worst = null;
      s.adds.forEach(function(a){ if(a.dd <= -2 && (!worst || a.dd < worst.dd)) worst = a; });
      if(worst && s.ret < 0){
        add(89, "onil", "在浮亏时加仓摊平成本",
          "第 " + worst.dB + " 天加仓时，你的持仓均价是 " + worst.avg.toFixed(2) +
          "，加仓价 " + worst.p.toFixed(2) + " 比均价低 " + Math.abs(worst.dd).toFixed(1) +
          "%。这一段最终 " + sgn(s.ret) + "%。",
          "欧奈尔：绝不向下摊平亏损。利弗莫尔也说过同样的话——亏损的头寸再加码，是把一个小错误变成一场灾难。",
          "补仓只补在浮盈的头寸上。浮亏时该做的是减仓或止损，不是摊低成本。", {at:worst.i, tag:"摊平亏损", side:"down"});
      }
      /* 浮盈时加仓 = 顺势加码 */
      var best = null;
      s.adds.forEach(function(a){ if(a.dd >= 2 && (!best || a.dd > best.dd)) best = a; });
      if(best && s.ret > 0){
        add(72, "liv", "顺势加仓，加在浮盈上",
          "第 " + best.dB + " 天加仓时，持仓均价 " + best.avg.toFixed(2) + "，加仓价 " +
          best.p.toFixed(2) + " 已在浮盈 " + best.dd.toFixed(1) + "%，这一段最终 " + sgn(s.ret) + "%。",
          "利弗莫尔：只有市场证明你对了，才可以加码。浮盈加仓的代价是抬高成本，但方向已经被验证。",
          "保持这个顺序——先小仓试错，确认后再加，错了只亏小仓。", {at:best.i, tag:"顺势加仓", side:"down", good:true});
      }
    }
    if(s.trims.length){
      var tr = s.trims[0], after = (endP/tr.p - 1)*100;
      if(after <= -5){
        add(74, "liv", "分批减仓躲过了一段下跌",
          "第 " + tr.dB + " 天先减掉一部分仓位，之后价格又跌了 " + Math.abs(after).toFixed(1) + "%。",
          "利弗莫尔：看不清的时候先减一半。分批离场让你在判断错的时候不至于满仓硬扛。",
          "减仓不是看空，是把主动权拿回来。剩下的仓位用移动止损保护。", {at:tr.i, tag:"减仓避险", side:"up", good:true});
      } else if(after >= 8){
        add(76, "liv", "减仓减早了",
          "第 " + tr.dB + " 天减掉一部分仓位，之后价格又涨了 " + after.toFixed(1) + "%。",
          "利弗莫尔：赚大钱靠的是坐着不动。趋势没被破坏就减仓，等于把最肥的一段让给了别人。",
          "减仓要有理由：跌破关键支撑、出现放量滞涨或上冲。单纯因为「已经赚了一点」就减，往往减在半山腰。",
          {at:tr.i, tag:"减早了", side:"up"});
      }
    }
  });

  /* 过度交易：按「完整进出」计数，分批建仓 / 减仓不算频繁 */
  if(roundTrips >= Math.max(6, Math.round(step/4))){
    add(80, "liv", "操作太频繁",
      step + " 天里你完成了 " + segs.length + " 轮进出" +
      (realTrades > roundTrips ? "（含分批共 " + realTrades + " 次操作）" : "") +
      "，平均每 " + (step/segs.length).toFixed(1) + " 天换一次手。",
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
      "这是最难学的一课，继续保持。", {at:segs[0].bi, tag:"拿住了", side:"down", good:true});
  }

  /* 市场层面：量价配合 */
  if(segRet >= 3 && volRatio <= 0.85){
    add(74, "vpa", "这段是缩量上涨",
      "行情涨了 " + segRet.toFixed(1) + "%，但上涨日的均量只有下跌日的 " + volRatio.toFixed(2) + " 倍。",
      "量价分析：价涨量缩是最可靠的反转预警之一。追高的人越来越少，上涨正在失去动力。",
      "遇到这种结构别追高，等回调到支撑位再看。");
  }

  /* ---- 威科夫：吸筹 / 派发阶段判定 ----
   * 价格横盘（区间振幅有限）时，用「上涨日均量 ÷ 下跌日均量」分辨：
   * 低位横盘 + 上涨放量 = 吸筹；高位横盘 + 上涨缩量 = 派发。
   * 阈值取 1.0：A 股上涨日均量天然略高（实测中位数 1.15），
   * 用 0.85 判定「上涨缩量」几乎不会触发。
   */
  var bandW = hi > lo ? (hi - lo)/lo*100 : 0;
  var endPos = hi > lo ? (endP - lo)/(hi - lo) : 0.5;
  var flatSeg = Math.abs(segRet) <= 6 && bandW <= 22 && step >= 15;
  if(flatSeg && volRatio >= 1.15 && endPos <= 0.55){
    add(76, "wyckoff", "低位横盘 + 上涨放量，像吸筹",
      "这段行情基本横盘（振幅 " + bandW.toFixed(1) + "%，收在区间 " +
      Math.round(endPos*100) + "% 分位），" +
      "但上涨日的均量是下跌日的 " + volRatio.toFixed(2) + " 倍。",
      "威科夫：吸筹和派发在价格上都是横的，只有成交量能分辨。低位横盘时上涨放量、下跌缩量，说明大资金在悄悄收货。",
      "吸筹区里别急着追涨杀跌。真正的买点是「弹簧」——缩量跌破支撑又迅速收复，那是最后的洗盘。");
  }
  if(flatSeg && volRatio <= 1.0 && endPos >= 0.45){
    add(75, "wyckoff", "高位横盘 + 上涨缩量，像派发",
      "这段行情基本横盘（振幅 " + bandW.toFixed(1) + "%，收在区间 " +
      Math.round(endPos*100) + "% 分位），" +
      "上涨日的均量只有下跌日的 " + volRatio.toFixed(2) + " 倍——" +
      (volRatio < 0.9 ? "上涨明显缺量。" : "上涨并没有量能优势。"),
      "威科夫：高位横盘时上涨缩量、下跌放量，说明大资金在借横盘出货。价格还撑得住，但需求已经在枯竭。",
      "派发区里别把「上冲」当突破追进去——缩量突破又跌回，是最后的逃命机会，不是买点。");
  }
  /* 弹簧（看涨）与上冲（看跌）——全段扫描 */
  var springs = [], thrusts = [];
  for(i = Math.max(PRE, 21); i <= s1; i++){
    if(isSpring(bars, i, relV)) springs.push(i);
    else if(isUpthrust(bars, i, relV)) thrusts.push(i);
  }
  if(springs.length && segRet > -3){
    var sp = springs[0];
    add(72, "wyckoff", "出现了「弹簧」",
      "第 " + (sp - PRE + 1) + " 天缩量（" + relV[sp].toFixed(2) + " 倍）跌破前 20 日低点，" +
      "收盘却站回支撑之上。",
      "威科夫：弹簧是吸筹末期的洗盘——大资金故意打压制造恐慌，把最后一批筹码震出来，然后迅速拉回。",
      "弹簧是较可靠的买点，但要用次日放量收阳来确认。缩量回踩不破前低，就是加码的机会。", {at:sp, tag:"弹簧", side:"down", good:true});
  }
  if(thrusts.length && segRet < 3){
    var tu = thrusts[0];
    add(71, "wyckoff", "出现了「上冲」",
      "第 " + (tu - PRE + 1) + " 天缩量（" + relV[tu].toFixed(2) + " 倍）突破前 20 日高点，" +
      "收盘却跌回阻力之下。",
      "威科夫：上冲是派发末期的诱多——大资金借突破的假象，把货倒给追高的人。",
      "真突破必须放量且站稳。缩量突破、次日就跌回，是假突破，离场而不是进场。", {at:tu, tag:"上冲", side:"up"});
  }

  /* ---- 墨菲：整段趋势结构 ---- */
  var endAlign = maAlign(s1);
  if(endAlign === 1 && segRet >= 5){
    add(68, "murphy", "均线呈多头排列，趋势明确",
      "结算时 MA5（" + ma5[s1].toFixed(2) + "）> MA10（" + ma10[s1].toFixed(2) +
      "）> MA20（" + ma20[s1].toFixed(2) + "），行情涨了 " + segRet.toFixed(1) + "%。",
      "墨菲：均线多头排列是顺势做多的环境。这种结构里最好的操作往往是不动——趋势指标在趋势明确时才可靠。",
      "顺势行情里别用 RSI/KDJ 找卖点，它们会长期钝化。跌破 MA20 才是离场信号。", {at:s1, tag:"多头排列", side:"up", good:true});
  }
  if(endAlign === -1 && segRet <= -5){
    add(67, "murphy", "均线呈空头排列，趋势向下",
      "结算时 MA5（" + ma5[s1].toFixed(2) + "）< MA10（" + ma10[s1].toFixed(2) +
      "）< MA20（" + ma20[s1].toFixed(2) + "），行情跌了 " + Math.abs(segRet).toFixed(1) + "%。",
      "墨菲：均线空头排列时，任何反弹都只是下跌途中的喘息。趋势向下时，现金比仓位更值钱。",
      "别在空头排列里抄底。等 MA5 上穿 MA10、价格站上 MA20，趋势转向的信号才成立。", {at:s1, tag:"空头排列", side:"down"});
  }
  /* 跳空缺口：放量向上跳空是强势启动 */
  var gaps = [];
  for(i = Math.max(PRE, 1); i <= s1; i++){
    if(bars[i][3] > bars[i-1][2] && relV[i] >= 1.3) gaps.push({i:i, up:true});
    else if(bars[i][2] < bars[i-1][3] && relV[i] >= 1.3) gaps.push({i:i, up:false});
  }
  if(gaps.length){
    var g = gaps[0];
    add(64, "murphy", g.up ? "出现放量向上跳空" : "出现放量向下跳空",
      "第 " + (g.i - PRE + 1) + " 天" + (g.up ? "向上" : "向下") + "跳空，量能是均量的 " +
      relV[g.i].toFixed(2) + " 倍。",
      g.up ? "墨菲：放量向上跳空代表市场情绪的突变，是强势启动的信号。缺口不补，趋势往往延续。"
           : "墨菲：放量向下跳空是破位信号。缺口一旦形成，往往成为后续反弹的阻力。",
      g.up ? "跳空缺口在三天内不被回补，是强势的证明；回补了，说明这次启动不牢靠。"
           : "向下跳空后别急着抄底。等缺口被回补、或者出现放量止跌，再考虑进场。", {at:g.i, tag:g.up ? "向上跳空" : "向下跳空", side:g.up ? "up" : "down"});
  }
  /* 连续涨停 / 跌停 */
  if(limitUp.length >= 2){
    var streak = 1, mx = 1;
    for(i = 1; i < limitUp.length; i++){
      if(limitUp[i] === limitUp[i-1] + 1){ streak++; mx = Math.max(mx, streak); } else streak = 1;
    }
    if(mx >= 2){
      add(65, "murphy", "出现连续涨停",
        "这段里有 " + mx + " 个连续涨停（" + lim + "% 限制）。",
        "连续涨停时成交量往往萎缩——想卖的人卖不掉，买的人排不上队。价格已经脱离基本面。",
        "涨停板上追不进去。开板那天通常伴随巨量，那是多空第一次真正的换手，别在那天追。", {at:limitUp[0], tag:"连涨停", side:"up"});
    }
  }
  if(limitDn.length >= 2){
    var dstreak = 1, dmx = 1;
    for(i = 1; i < limitDn.length; i++){
      if(limitDn[i] === limitDn[i-1] + 1){ dstreak++; dmx = Math.max(dmx, dstreak); } else dstreak = 1;
    }
    if(dmx >= 2){
      add(66, "murphy", "出现连续跌停",
        "这段里有 " + dmx + " 个连续跌停（" + lim + "% 限制）。",
        "连续跌停是最危险的形态：每天只有卖盘没有买盘，持仓根本跑不掉。",
        "这就是「止损要提前」的原因。等跌到封板再想跑，往往已经来不及了。", {at:limitDn[0], tag:"连跌停", side:"down"});
    }
  }
  /* 买入高潮 */
  var bc = climax.filter(function(c){ return c.up && c.cpos <= 0.4; });
  if(bc.length){
    add(73, "vpa", "出现了买入高潮",
      "第 " + (bc[0].i - PRE + 1) + " 天放出 " + bc[0].relV.toFixed(1) +
      " 倍巨量，却冲高回落收在低位。",
      "量价分析：买入高潮是狂热的买盘被知情卖方接走，需求就此耗尽，往往是顶部信号。",
      "高位出现巨量长上影，先减仓再说，别在那天追进去。", {at:bc[0].i, tag:"买入高潮", side:"up"});
  }
  /* 卖出高潮 */
  var sc = climax.filter(function(c){ return !c.up && c.cpos >= 0.6; });
  if(sc.length){
    add(69, "vpa", "出现了卖出高潮",
      "第 " + (sc[0].i - PRE + 1) + " 天放出 " + sc[0].relV.toFixed(1) +
      " 倍巨量，盘中大跌却收在高位。",
      "量价分析：恐慌性抛售被知情买方吸收，供给耗尽，底部正在形成。",
      "低位巨量长下影往往是机会，但要先等回测确认——回测时量能必须明显缩小。", {at:sc[0].i, tag:"卖出高潮", side:"down"});
  }
  /* 搅动 */
  if(an.churn >= 3){
    add(66, "vpa", "多次出现「高量窄幅」的搅动",
      "这段里有 " + an.churn + " 天是巨量却几乎没涨没跌。",
      "量价分析：高努力却只有小结果，说明大量买盘被等量的卖盘吸收——高位是派发，低位是吸筹。",
      "遇到这种K线先看位置：高位放量滞涨要警惕，低位放量抗跌可留意。", {at:churnIdx, tag:"搅动", side:"up"});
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
      "这是较强的反转信号，但仍要等下一根收阳确认，别抢在确认之前。", {at:hm.i, tag:"锤子线", side:"down", good:true});
  }
  if(star.length){
    var st = star[0];
    add(70, "nison", "高位出现放量流星线",
      "第 " + (st.i - PRE + 1) + " 天冲高回落收出流星线，量能是均量的 " + st.relV.toFixed(2) +
      " 倍，此前 6 天已涨 " + st.prior.toFixed(1) + "%。",
      "尼森：高位长上影配放量，说明卖方在高位积极拒绝更高的价格，是顶部警告。",
      "高位出现这种形态先减仓，等回落到支撑再看。", {at:st.i, tag:"流星线", side:"up"});
  }
  if(doji.length && !hammer.length && !star.length){
    var dj = doji[0];
    add(62, "nison", "出现放量十字星",
      "第 " + (dj.i - PRE + 1) + " 天收出十字星，量能是均量的 " + dj.relV.toFixed(2) + " 倍。",
      "尼森：十字星配高量，是多空激烈交战、巨大努力却没有结果——通常预示一次重要转折。",
      "十字星本身不给方向，等下一根K线给答案再动手。", {at:dj.i, tag:"十字星", side:"up"});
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
  /* 补上趋势结构与波动率 */
  verdict += endAlign === 1 ? " · 均线多头排列"
           : endAlign === -1 ? " · 均线空头排列" : "";
  if(limitUp.length || limitDn.length){
    verdict += " · 涨停 " + limitUp.length + " 次 / 跌停 " + limitDn.length + " 次";
  }

  return {
    market: {ret:segRet, volRatio:volRatio, hi:hi, lo:lo, verdict:verdict, an:an,
             align:endAlign, atr:at[s1], limitPct:lim,
             limitUp:limitUp.length, limitDn:limitDn.length},
    stats:  {buys:nBuy, sells:nSell, realTrades:realTrades, roundTrips:roundTrips,
             adds:segs.reduce(function(a, s){ return a + s.adds.length; }, 0),
             trims:segs.reduce(function(a, s){ return a + s.trims.length; }, 0),
             heldDays:heldDays, flatDays:flatDays, segs:segs},
    items:  items
  };
}

var api = {analyze:analyze, BOOKS:BOOKS, ESSENCE:ESSENCE};
if(typeof module !== "undefined" && module.exports) module.exports = api;
else root.Coach = api;
})(typeof window !== "undefined" ? window : globalThis);
