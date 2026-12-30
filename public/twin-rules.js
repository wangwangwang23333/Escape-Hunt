export const twinLimits=Object.freeze({min:2,max:14,capacity:10});

// Keep inactive choices so a host can switch bridge modes without losing
// individual rewards or services. The engine applies their prerequisites.
export const defaultTwinRules=Object.freeze({
  dynamic:true,power:true,gas:false,mask:true,oneCoin:true,
  engineer:true,auction:false,economy:true,scout:true,
  ferry:true,gear:true,shadowPaths:true,heat:true,
  bounty:true,delivery:true,traffic:true,rush:true,boat:true,order:true
});
const keys=Object.keys(defaultTwinRules);
export function validTwinRules(rules){
  return rules!==null&&typeof rules==='object'&&!Array.isArray(rules)&&
    Object.keys(rules).length===keys.length&&
    keys.every(key=>Object.hasOwn(rules,key)&&typeof rules[key]==='boolean')&&
    !(rules.engineer&&rules.auction);
}
