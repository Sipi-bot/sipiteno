// Profitable-category analogs, 28 Dec 2026.
// Evidence basis: external x402 earnings concentrate in token verdicts,
// payments/purchase, inference, crypto data, search/research and enrichment.
// These tools are the decision layer for inputs an agent already collected.
// They do not fetch market data, sell inventory, run inference, or claim
// demand. Every score is deterministic and the formula is returned.
const clamp=(n,a=0,b=100)=>Math.max(a,Math.min(b,n));
const r2=n=>Math.round(n*100)/100;
function tool({slug,title,price,category,description,inputs,score,verdicts,reasons}){
  const params={};const exampleQuery={};
  for(const [name,example,desc,min,max] of inputs){
    params[name]={description:`${desc} (number, ${min} to ${max})`,example:String(example)};
    exampleQuery[name]=String(example);
  }
  const exampleInputs=Object.fromEntries(inputs.map(i=>[i[0],i[1]]));
  const exampleScore=r2(clamp(score(exampleInputs)));
  const verdictFor=s=>s>=verdicts[0][0]?verdicts[0][1]:s>=verdicts[1][0]?verdicts[1][1]:verdicts[2][1];
  return {
    slug,path:"/api/x402/"+slug,method:"GET",priceAtomic:Math.round(price*1e6),
    priceLabel:String(price),serviceName:"Sipiteno "+title,category,
    tags:["agents","verdict","decision",category],
    description:description+" Inputs: "+inputs.map(i=>i[0]).join(", ")+". Returns score 0 to 100, verdict and reasons from supplied inputs only. It does not fetch external data. $"+price+" USDC on Base. Preview at /api/x402/"+slug+"-preview.",
    params,required:inputs.map(i=>i[0]),exampleQuery,
    outputSchema:{type:"object",properties:{score:{type:"number"},verdict:{type:"string"},reasons:{type:"array",items:{type:"string"}},inputs:{type:"object"}},required:["score","verdict","reasons"]},
    outputExample:{score:exampleScore,verdict:verdictFor(exampleScore),reasons:reasons(exampleInputs,exampleScore),inputs:exampleInputs},
    validate(q){
      const value={};
      for(const [name,example,desc,min,max] of inputs){
        const raw=q&&q[name];
        if(raw===undefined||raw===""||raw===null)return{ok:false,error:"missing_"+name,hint:"send "+name+"=<number> (example "+example+")"};
        const n=Number(raw);
        if(!Number.isFinite(n))return{ok:false,error:"invalid_"+name,hint:name+" must be a finite number"};
        if(n<min||n>max)return{ok:false,error:name+"_out_of_range",hint:name+" must be "+min+" to "+max};
        value[name]=n;
      }
      return{ok:true,value};
    },
    async run(v){
      const s=r2(clamp(score(v)));
      return{ok:true,result:{score:s,verdict:verdictFor(s),reasons:reasons(v,s),inputs:v,evidence_basis:"deterministic decision score from supplied inputs, no external data fetched"}};
    }
  };
}
const SPECS=[
 tool({
  slug:"inference-route-value-verdict",title:"Inference Route Value Verdict",price:0.01,category:"inference",
  description:"For an agent choosing between model routes, this scores quality per dollar and latency before it buys inference.",
  inputs:[["quality_score",82,"Benchmark quality score",0,100],["cost_per_1k_tokens_usd",0.004,"Route cost per 1k tokens in USD",0,10],["latency_ms",900,"Expected latency in ms",0,120000],["context_k_tokens",128,"Context window in k tokens",0,10000],["uptime_pct",99.5,"Route uptime percent",0,100]],
  score:v=>v.quality_score*0.55+clamp(100-v.cost_per_1k_tokens_usd*2500)*0.2+clamp(100-v.latency_ms/50)*0.1+clamp(v.context_k_tokens/2)*0.05+v.uptime_pct*0.1,
  verdicts:[[75,"route_preferred"],[50,"route_acceptable"] ,[0,"route_avoid"]],
  reasons:v=>[v.cost_per_1k_tokens_usd<=0.01?"low token cost":"token cost is material",v.latency_ms<=1500?"latency fits interactive agents":"latency may break interactive flow",v.uptime_pct>=99?"uptime supports paid routing":"uptime risk needs fallback"]
 }),
 tool({
  slug:"digital-purchase-margin-guard",title:"Digital Purchase Margin Guard",price:0.02,category:"payments",
  description:"For an agent reselling gift cards, game items or digital goods, this checks margin after fees and fraud reserve before purchase.",
  inputs:[["face_value_usd",50,"Face or resale value in USD",0,1000000],["purchase_cost_usd",36,"Purchase cost in USD",0,1000000],["fee_pct",3,"Platform and payment fee percent",0,100],["fraud_reserve_pct",4,"Fraud and chargeback reserve percent",0,100],["expected_sell_through_pct",85,"Expected sell through percent",0,100]],
  score:v=>clamp(((v.face_value_usd*(v.expected_sell_through_pct/100)*(1-(v.fee_pct+v.fraud_reserve_pct)/100)-v.purchase_cost_usd)/Math.max(v.purchase_cost_usd,0.01) )*150+50),
  verdicts:[[70,"buy_margin_ok"],[45,"buy_with_limits"],[0,"do_not_buy"]],
  reasons:v=>{const net=v.face_value_usd*(v.expected_sell_through_pct/100)*(1-(v.fee_pct+v.fraud_reserve_pct)/100)-v.purchase_cost_usd;return["expected net margin USD "+r2(net),v.fraud_reserve_pct>=5?"fraud reserve is high":"fraud reserve is contained",v.expected_sell_through_pct>=80?"sell through supports inventory risk":"sell through is the main risk"]}
 }),
 tool({
  slug:"seller-wash-revenue-score",title:"Seller Wash Revenue Score",price:0.02,category:"seller-audit",
  description:"For a catalog or buyer checking seller revenue quality, this scores organic demand from payer concentration, repeat rate and self loop share.",
  inputs:[["unique_payers_30d",120,"Unique paying wallets in 30 days",0,10000000],["repeat_payer_pct",35,"Repeat payer percent",0,100],["top_wallet_share_pct",18,"Revenue share of top wallet percent",0,100],["self_loop_share_pct",5,"Estimated self loop share percent",0,100],["revenue_30d_usd",850,"Revenue in 30 days USD",0,100000000]],
  score:v=>clamp(v.unique_payers_30d/3)*0.25+v.repeat_payer_pct*0.3+(100-v.top_wallet_share_pct)*0.2+(100-v.self_loop_share_pct)*0.2+clamp(v.revenue_30d_usd/20)*0.05,
  verdicts:[[70,"organic_demand_likely"],[45,"mixed_demand"],[0,"wash_risk_high"]],
  reasons:v=>[v.repeat_payer_pct>=25?"repeat payers support organic demand":"repeat payer rate is weak",v.top_wallet_share_pct<=30?"payer concentration is acceptable":"one wallet dominates revenue",v.self_loop_share_pct<=10?"self loop share is low":"self loop share undermines revenue claim"]
 }),
 tool({
  slug:"endpoint-demand-quality-score",title:"Endpoint Demand Quality Score",price:0.01,category:"seller-audit",
  description:"For a seller deciding whether to invest in an endpoint, this scores demand quality from calls, unique payers, repeat rate and revenue per call.",
  inputs:[["paid_calls_30d",900,"Paid calls in 30 days",0,100000000],["unique_payers_30d",140,"Unique payers in 30 days",0,10000000],["repeat_payer_pct",28,"Repeat payer percent",0,100],["revenue_30d_usd",18,"Revenue in 30 days USD",0,100000000],["probe_failure_pct",2,"Probe failure percent",0,100]],
  score:v=>clamp(v.paid_calls_30d/20)*0.25+clamp(v.unique_payers_30d/2)*0.25+v.repeat_payer_pct*0.25+clamp(v.revenue_30d_usd)*0.15+(100-v.probe_failure_pct)*0.1,
  verdicts:[[70,"invest_in_distribution"],[45,"test_more_channels"],[0,"fix_or_kill"]],
  reasons:v=>[v.unique_payers_30d>=50?"payer breadth is real":"payer breadth is thin",v.repeat_payer_pct>=20?"repeat use exists":"repeat use is not proven",v.probe_failure_pct<=5?"buyability is stable":"probe failures leak paid calls"]
 }),
 tool({
  slug:"agent-call-profitability-guard",title:"Agent Call Profitability Guard",price:0.005,category:"payments",
  description:"For an agent before paying for any API call, this checks expected value after call price, success probability and downstream margin.",
  inputs:[["expected_value_usd",0.4,"Expected gross value if call succeeds USD",0,1000000],["call_price_usd",0.02,"Paid call price USD",0,100000],["success_probability_pct",80,"Success probability percent",0,100],["retry_cost_usd",0.01,"Expected retry cost USD",0,100000],["time_value_usd",0.05,"Value of time saved USD",0,1000000]],
  score:v=>clamp(((v.expected_value_usd*(v.success_probability_pct/100)+v.time_value_usd-v.call_price_usd-v.retry_cost_usd)/Math.max(v.call_price_usd,0.001))*2+50),
  verdicts:[[65,"pay_call"],[45,"pay_only_if_no_free_route"],[0,"do_not_pay"]],
  reasons:v=>{const ev=v.expected_value_usd*(v.success_probability_pct/100)+v.time_value_usd-v.call_price_usd-v.retry_cost_usd;return["expected net value USD "+r2(ev),v.success_probability_pct>=70?"success probability supports payment":"success probability is weak","compare with free preview before paying"]}
 }),
 tool({
  slug:"paid-call-repeat-probability",title:"Paid Call Repeat Probability",price:0.01,category:"seller-audit",
  description:"For a seller forecasting repeat paid calls, this estimates repeat probability from job frequency, result usefulness, price fit and integration depth.",
  inputs:[["job_frequency_per_month",20,"How often buyer job occurs monthly",0,100000],["usefulness_score",80,"Result usefulness score",0,100],["price_to_value_pct",5,"Call price as percent of job value",0,1000],["integration_depth_score",60,"Integration depth score",0,100],["free_substitute_score",30,"Free substitute strength score",0,100]],
  score:v=>clamp(v.job_frequency_per_month*2)*0.25+v.usefulness_score*0.3+clamp(100-v.price_to_value_pct*4)*0.2+v.integration_depth_score*0.15+(100-v.free_substitute_score)*0.1,
  verdicts:[[70,"repeat_likely"],[45,"repeat_possible"],[0,"one_off_risk"]],
  reasons:v=>[v.job_frequency_per_month>=10?"job repeats often enough":"job frequency is low",v.price_to_value_pct<=10?"price fits job value":"price eats too much job value",v.free_substitute_score<=40?"free substitute is weak":"free substitute can replace paid call"]
 }),
 tool({
  slug:"market-data-decision-score",title:"Market Data Decision Score",price:0.01,category:"crypto-data",
  description:"For a trading agent buying market data, this scores whether spread, volume, volatility and freshness support a decision.",
  inputs:[["spread_pct",0.4,"Bid ask spread percent",0,100],["volume_24h_usd",2500000,"24h volume USD",0,100000000000],["volatility_24h_pct",6,"24h volatility percent",0,1000],["data_age_seconds",20,"Data age in seconds",0,86400],["liquidity_depth_usd",500000,"Liquidity depth USD",0,100000000000]],
  score:v=>clamp(100-v.spread_pct*40)*0.3+clamp(v.volume_24h_usd/50000)*0.25+clamp(100-Math.abs(v.volatility_24h_pct-8)*5)*0.15+clamp(100-v.data_age_seconds/6)*0.15+clamp(v.liquidity_depth_usd/10000)*0.15,
  verdicts:[[70,"data_supports_decision"],[45,"use_with_limits"],[0,"do_not_trade_on_this"]],
  reasons:v=>[v.spread_pct<=1?"spread is tradable":"spread is too wide",v.data_age_seconds<=60?"data is fresh":"data is stale",v.liquidity_depth_usd>=100000?"depth supports size":"depth limits trade size"]
 }),
 tool({
  slug:"enrichment-lead-quality-verdict",title:"Enrichment Lead Quality Verdict",price:0.01,category:"enrichment",
  description:"For a prospecting agent buying company enrichment, this scores lead quality from fit, contactability, intent and data freshness.",
  inputs:[["fit_score",78,"Ideal customer fit score",0,100],["contactability_score",70,"Contactability score",0,100],["intent_score",55,"Buying intent score",0,100],["data_age_days",20,"Enrichment data age days",0,3650],["company_size_fit_pct",80,"Company size fit percent",0,100]],
  score:v=>v.fit_score*0.3+v.contactability_score*0.25+v.intent_score*0.25+clamp(100-v.data_age_days)*0.1+v.company_size_fit_pct*0.1,
  verdicts:[[70,"pursue_lead"],[45,"nurture_lead"],[0,"skip_lead"]],
  reasons:v=>[v.intent_score>=50?"intent signal exists":"intent signal is weak",v.contactability_score>=60?"lead is contactable":"contact path is weak",v.data_age_days<=90?"data is fresh enough":"data may be stale"]
 })
];
export const PROFITABLE_ANALOG_TOOLS=Object.fromEntries(SPECS.map(t=>[t.slug,t]));
export const PROFITABLE_ANALOG_COUNT=SPECS.length;
