// Catalog of 202 animals (A-Z) with procedural 3D traits encoded as a Base-92 bitstream
const ARCHS = ['quadruped', 'bird', 'aquatic', 'serpent', 'turtle', 'biped'];
const EARS = ['tall', 'pointed', 'none', 'round', 'tufted', 'floppy', 'flat'];
const SNOUTS = ['long', 'pointed', 'medium', 'flat', 'wide'];
const TAILS = ['thick', 'short', 'curved', 'flat', 'none', 'long', 'bushy', 'fan'];
const WINGS = ['wide', 'short', 'medium'];
const BEAKS = ['long', 'short', 'none', 'hooked', 'medium', 'flat'];
const HORNS = ['curved', 'short', 'wide'];
const HORN = ['spiral', 'nose'];
const SHELLS = ['domed', 'spiky'];
const BOOLS = ['hump', 'mane', 'tusks', 'antlers', 'crest', 'hood', 'claws', 'dorsal', 'trunk', 'tentacles'];
const TAG_BITS = [24, 8, 8, 3, 3, 3, 2, 3, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const NAMES = "aardvark albatross alligator alpaca anaconda angelfish ant antelope ape armadillo baboon badger bat bear beaver bee beetle bison boar bobcat buffalo bull butterfly camel capybara caribou cat caterpillar cheetah chicken chimpanzee chinchilla chipmunk cobra cockatoo cougar cow coyote crab crane crocodile crow deer dingo dog dolphin donkey dove dragonfly duck eagle eel elephant elk emu falcon ferret finch flamingo fox frog gazelle gecko gerbil giraffe goat goose gopher gorilla grasshopper grizzly guineapig hamster hare hawk hedgehog heron hippo hippopotamus horse hummingbird hyena ibex ibis iguana impala jackal jaguar jellyfish kangaroo kingfisher koala komodo kudu lemur leopard lion lizard llama lobster lynx macaw manatee mandrill marmot meerkat mink mole mongoose monkey moose mouse mule narwhal newt nightingale ocelot octopus opossum orangutan orca ostrich otter owl ox panda panther parrot peacock pelican penguin pheasant pig pigeon platypus polarbear pony porcupine porpoise puffin puma python quail quokka rabbit raccoon ram rat rattlesnake raven reindeer rhino rhinoceros robin rooster salamander salmon scorpion seagull seahorse seal shark sheep shrew skunk sloth snail snake sparrow spider squid squirrel starfish stingray stork swan tapir tiger toad tortoise toucan trout turkey turtle urchin urial viper vulture wallaby walrus warthog wasp weasel whale wolf wolverine wombat woodpecker worm xerus yak zebra";
const TRAITS = "FbW'B-6EZ!@(Za+C`1{/sgC83[:G3>e2,qg)6&>Sb8[8Qfg-w6}y4(V97.2%r8}'#%<$ob6_V+,PK&Q5?rl$4HXDG!+Op?l^VDt2>^d1[Jc)/-z=O8fN3J^DR4_+{X@esh*<A1lDh+Xj3;R)!D@lB&U!~aggB.{XB>>-z`twptUD|Oqds6!lo;b$&;.fd1|pWJsC_(Nc>&04:DRk:RI2[TkKiRY'cU{;1$;#Q<1+P[Fb;T*WU#gmi7|RfNy=`!F(oa+C`1{/BXs'zx}y@OR+G;xCpZ_0]<WCaYu=}2736$2nq)ISu:E)RQl*y41!EO_xhS<nKu8P%9ID,9Eq|[6UpEV3ghb#[h>4.Tl(}%T7M]'PVg{8R2MTK#W]_ve9:ZZ$k'R`/<`1/,H#|^sYb8->()e&[Te.-P:=/E:H>^u@&=O$_'vK63g7e#7Fx$_$]5Yc#VRgRoF[l`}8:!G^_4P(on{8$<0=@XWh!U_a{p2^8?1!a#KX1Csk&%WWJTztn2]*dkTZ`8B_c-:#~eWD_0qew'f($6NCB1e24$e8L[2!d9>-*HV.xgZ!sF`^_D@/R2fM`m>$a'76o^wR|qk4bw3Iv!6)]8!V:ll8>!N^g?@3VB1t&fcNp1Y%G0t'>=>Gs.w.sgY1x-=$E(=6v]:$FTwD!*$!(fJ^_4qqP;+Z_N?5O%L07&$ch;M!W.9OvN5wc]2b:lKqi,RqooD*hC~03%FH2_g>Y#s$FneZBV('/$J<~0O8/MduI)Q:8lO)G8AsR/|!_.Qn{n#q?ya#P#>&m>Z<tg8G&CQz4q;!^NKHL9Ht!!G$n`XCoNN^a?q`.l#<~H#Qy/K]E*}FV?W^yQ``e>6.6pnhs4(UJ!w'2T^?f1=Fdsh+HHXDG!E%jaHOylV+|iFXs'L$_@C^XS'0T.>Ek`}e;$m!/+/3.$/-^*p;^'G[)+V?Q!1c['+6c[w1ghSq+S`9XCGf>-q1Y%G0GT!Oe.))/3ZSw=.LW'{U}l8-i?lW.5FdVchaZ'<O#VHS}6@DJTk*!PVh&!e8{TzN)+d]@QX>>6le5$q.qep*C&F%o#`,{pZhZ5petw'uQ#YO0OrMl^_D>9F3M[WoV]wlu.sIF;V5|+kjGHR);?@)TO.7_qc'r5j1lYsF#Isa&6*X=.IQ'[?sm[E!S82Es(m>eyx/po>!@.>0i2xp[t^g!:s6WTWo{^wC:#>3B*|^kN%IZch-zYTZ'ZA_6!";

export const ANIMAL_COUNT = 202;

let CHUNKS = null;
let BIT_MAP = null;
const CACHE = new Map();

function readAt(bitOffset, n) {
  const cIdx = (bitOffset / 13) | 0;
  const rem = bitOffset - cIdx * 13;
  let val = CHUNKS[cIdx] >>> rem;
  const avail = 13 - rem;
  if (avail < n) val |= CHUNKS[cIdx + 1] << avail;
  return val & ((1 << n) - 1);
}

function ensureIndex() {
  if (BIT_MAP) return;
  const lut = new Uint8Array(128);
  let k = 0;
  lut[33] = k++;
  for (let c = 35; c <= 91; c++) lut[c] = k++;
  for (let c = 93; c <= 126; c++) lut[c] = k++;

  const pairCount = TRAITS.length >> 1;
  CHUNKS = new Uint16Array(pairCount + 1);
  for (let i = 0; i < pairCount; i++) {
    CHUNKS[i] = lut[TRAITS.charCodeAt(i * 2)] + lut[TRAITS.charCodeAt(i * 2 + 1)] * 92;
  }

  BIT_MAP = new Map();
  let strPos = 0;
  let bitPos = 0;
  const len = NAMES.length;
  while (strPos < len) {
    let sp = NAMES.indexOf(' ', strPos);
    if (sp === -1) sp = len;
    BIT_MAP.set(NAMES.slice(strPos, sp), bitPos);
    const optCount = readAt(bitPos + 9, 3);
    bitPos += 12;
    for (let j = 0; j < optCount; j++) {
      const tag = readAt(bitPos, 5);
      bitPos += 5 + TAG_BITS[tag];
    }
    strPos = sp + 1;
  }
}

function decodeAt(name, bitPos) {
  let hit = CACHE.get(name);
  if (hit) return hit;

  const read = (n) => {
    const v = readAt(bitPos, n);
    bitPos += n;
    return v;
  };

  const traits = {
    arch: ARCHS[read(3)],
    scale: (read(6) + 70) / 100,
  };
  const optCount = read(3);
  for (let i = 0; i < optCount; i++) {
    const tag = read(5);
    if (tag === 0) traits.bodyScale = [read(8) / 100, read(8) / 100, read(8) / 100];
    else if (tag === 1) traits.legScale = read(8) / 100;
    else if (tag === 2) traits.neckScale = (read(8) + 100) / 100;
    else if (tag === 3) traits.ears = EARS[read(3)];
    else if (tag === 4) traits.snout = SNOUTS[read(3)];
    else if (tag === 5) traits.tail = TAILS[read(3)];
    else if (tag === 6) traits.wings = WINGS[read(2)];
    else if (tag === 7) traits.beak = BEAKS[read(3)];
    else if (tag === 8) traits.horns = HORNS[read(2)];
    else if (tag === 9) traits.horn = HORN[read(1)];
    else if (tag === 10) traits.shell = SHELLS[read(1)];
    else if (tag === 11) traits.fins = 'tall';
    else traits[BOOLS[tag - 12]] = true;
  }

  hit = { name, traits };
  CACHE.set(name, hit);
  return hit;
}

function normalizeName(raw) {
  const n = raw.length;
  if (n === 0) return '';
  let clean = true;
  for (let i = 0; i < n; i++) {
    const c = raw.charCodeAt(i);
    if (c < 97 || c > 122) {
      clean = false;
      break;
    }
  }
  if (clean) return raw;
  let out = '';
  for (let i = 0; i < n; i++) {
    const c = raw.charCodeAt(i);
    if (c >= 97 && c <= 122) out += raw[i];
    else if (c >= 65 && c <= 90) out += String.fromCharCode(c + 32);
  }
  return out;
}

export function findAnimal(rawInput) {
  if (!rawInput) return null;
  const cleaned = normalizeName(rawInput);
  if (!cleaned) return null;
  ensureIndex();
  const bitPos = BIT_MAP.get(cleaned);
  if (bitPos !== undefined) return decodeAt(cleaned, bitPos);
  if (cleaned.charCodeAt(cleaned.length - 1) === 115) {
    const singular = cleaned.slice(0, -1);
    const sBit = BIT_MAP.get(singular);
    if (sBit !== undefined) return decodeAt(singular, sBit);
  }
  return null;
}
