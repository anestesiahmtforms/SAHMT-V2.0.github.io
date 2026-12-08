/** A proportion remains unrounded until it is presented to the user. */
export const validRatio=value=>Number.isFinite(value)&&value>=0&&value<=1;

/** Capacity charts can explicitly allow totals above their planned denominator. */
export const validChartRatio=(value,options={})=>Number.isFinite(value)&&value>=0&&(value<=1||options?.allowOverflow===true);

/** Visual bands requested for every chart, separate from clinical attainment. */
export function classifyChartBand(ratio,target,options={}) {
 if(!validChartRatio(ratio,options)||!validRatio(target))return null;
 const halfBoundary=target/2;
 const band=options?.higherIsBetter ? (ratio>=target?'green':ratio>=halfBoundary?'yellow':'red') :
  target===0?(ratio===0?'green':'red'):
  ratio>target?'red':ratio<halfBoundary?'green':'yellow';
 return {band,target,halfBoundary};
}

function higherHalfBoundary(target) {
 // Build the midpoint from the target's decimal value. Binary addition alone
 // places (1 + .985) / 2 below .9925 and misclassifies exact 99.25% compliance.
 const [coefficient,exponent='0']=String(target).split('e');
 const [whole,fraction='']=coefficient.split('.');
 const places=fraction.length-Number(exponent);
 const numerator=BigInt(whole+fraction),denominator=10n**BigInt(places);
 return Number(`${(denominator+numerator)*5n}e-${places+1}`);
}

/** Classifies an explicit target; this module supplies no clinical defaults. */
export function classifyThreshold(ratio,direction,target,options={}) {
 if(!validRatio(ratio)||!validRatio(target)||!['lower','higher'].includes(direction))return null;
 if(options===null||typeof options!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(options)))return null;
 const {inclusive=true}=options;
 if(typeof inclusive!=='boolean')return null;
 const halfBoundary=direction==='lower'?target/2:higherHalfBoundary(target);
 let band;
 if(!inclusive&&ratio===target){
  band='red';
 }else if(direction==='lower'){
  band=target===0?(ratio===0?'green':'red'):ratio>target?'red':ratio>=halfBoundary?'yellow':'green';
 }else{
  // Compare on the original axis to avoid rounding from subtracting near-one values.
  band=target===1?(ratio===1?'green':'red'):ratio<target?'red':ratio<=halfBoundary?'yellow':'green';
 }
 return {band,target,halfBoundary};
}

export function validatedTarget(result) {
 return result?.targetValidated===true&&['INSTITUTION','WORKSHEET'].includes(result?.targetSource)&&validRatio(result?.target)
  ?result.target:null;
}
