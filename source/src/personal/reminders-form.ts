import {parseReminderBook, previewReminder, setReminderRule, upsertReminderCase, wallTimeToUtc,
  type ReminderBook, type ReminderCase, type ReminderKind, type ReminderMode, type ReminderRule} from './reminders.js';
import type {ReminderCopyKey} from './reminders-copy.js';

export const reminderKinds: readonly ReminderKind[] = ['parking', 'refund', 'file'];
const modes: readonly ReminderMode[] = ['profile', 'digest', 'alert'];
type Translate = (key: ReminderCopyKey) => string;
type Stage = (candidate: ReminderBook, description: string) => void;
type Report = (error: unknown) => void;

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}
export function labelNode<K extends keyof HTMLElementTagNameMap>(tag: K, key: ReminderCopyKey, t: Translate): HTMLElementTagNameMap[K] {
  const node = element(tag, t(key)); node.dataset.reminderCopy = key; return node;
}
export function button(key: ReminderCopyKey, t: Translate, act: () => void, primary = false): HTMLButtonElement {
  const node = labelNode('button', key, t);
  node.type = 'button'; node.className = primary ? 'primary' : 'secondary';
  node.addEventListener('click', act); return node;
}
function field(label: ReminderCopyKey, control: HTMLInputElement | HTMLSelectElement, t: Translate): HTMLLabelElement {
  const wrap = element('label'); wrap.className = 'field';
  wrap.append(labelNode('span', label, t), control); return wrap;
}
function input(id: string, type: string, value = ''): HTMLInputElement {
  const node = element('input'); node.id = 'reminder-' + id; node.type = type; node.value = value; return node;
}
function check(id: string, value: boolean): HTMLInputElement {
  const node = input(id, 'checkbox'); node.checked = value; return node;
}
function numeric(id: string, value: string, min: number, max: number, step = 1): HTMLInputElement {
  const node = input(id, 'number', value); node.min = String(min); node.max = String(max); node.step = String(step); return node;
}
function options<K extends string>(id: string, choices: readonly K[], current: K, text: (key: K) => ReminderCopyKey, t: Translate): HTMLSelectElement {
  const node = element('select'); node.id = 'reminder-' + id;
  for (const key of choices) {
    const option = labelNode('option',text(key),t); option.value = key; node.append(option);
  }
  node.value = current; return node;
}
function cents(value: HTMLInputElement): number | null {
  if (value.value === '') return null;
  if (!value.validity.valid || !Number.isFinite(value.valueAsNumber)) throw new Error('REMINDER_BOOK_INVALID');
  return Math.round(value.valueAsNumber * 100);
}
function money(value: number | null): string { return value === null ? '' : String(value / 100); }

export function localDateTime(utc: string, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:timezone, hourCycle:'h23', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'}).formatToParts(new Date(utc));
  const part = (key: string): string => parts.find(item => item.type === key)?.value ?? '';
  return part('year') + '-' + part('month') + '-' + part('day') + 'T' + part('hour') + ':' + part('minute');
}
export function dateNode(iso: string, timezone: string): HTMLTimeElement {
  const node = element('time',localDateTime(iso,timezone).replace('T',' ')); node.dateTime = iso; return node;
}
export function times(book: ReminderBook, item: ReminderCase, timezone: string, t: Translate): HTMLElement {
  const region = element('div'); region.dataset.reminderPreview = '';
  const rows = previewReminder(book,item,timezone,new Date());
  if (!rows.length) {region.append(labelNode('p','noTimes',t)); return region;}
  region.append(labelNode('strong','upcoming',t));
  const list = element('ul');
  for (const row of rows) {
    const line = element('li');
    line.append(dateNode(row.at,timezone), ' · ', labelNode('span',row.mode,t));
    if (row.reason === 'quiet') line.append(' · ',labelNode('span','quietLabel',t));
    if (row.reason === 'overlap') line.append(' · ',labelNode('span','overlap',t));
    list.append(line);
  }
  region.append(list); return region;
}

function ruleFields(kind: ReminderKind, current: ReminderRule, t: Translate): {fieldset: HTMLFieldSetElement; read(): ReminderRule} {
  const box = element('fieldset');
  const mode = options('mode',modes,current.mode,key=>key,t);
  box.append(field('mode',mode,t));
  const timing = element('fieldset'); timing.append(labelNode('legend','timing',t));
  const rows = element('div'); timing.append(rows);
  const add = button('addTime',t,()=>appendOffset(0));
  const readers = new Map<HTMLElement,()=>number>();
  let counter = 0;
  function appendOffset(offset: number): void {
    if (readers.size >= 3) return;
    const row = element('div'); row.className = 'memory-controls';
    const ident = 'offset-' + (++counter);
    const direction = options(ident+'-when',['before','at','after'] as const,offset<0?'before':offset>0?'after':'at',key=>key,t);
    const unit = Math.abs(offset)>0 && offset%1440===0 ? 'days' : Math.abs(offset)>0 && offset%60===0 ? 'hours' : 'minutes';
    const factors = {minutes:1,hours:60,days:1440} as const;
    const count = numeric(ident+'-count',String(offset===0?1:Math.abs(offset)/factors[unit]),1,43200);
    const units = options(ident+'-unit',['minutes','hours','days'] as const,unit,key=>key,t);
    const countField = field('interval',count,t), unitField = field('unit',units,t);
    const sync = (): void => {
      countField.hidden = unitField.hidden = direction.value === 'at';
      count.disabled = units.disabled = direction.value === 'at';
      count.required = !count.disabled; count.max = String(43200 / factors[units.value as keyof typeof factors]);
    };
    direction.addEventListener('change',sync); units.addEventListener('change',sync);
    row.append(field('timing',direction,t),countField,unitField,button('removeTime',t,()=>{
      row.remove(); readers.delete(row); add.disabled = false;
    }));
    readers.set(row,()=> direction.value==='at' ? 0 : (direction.value==='before'?-1:1)*count.valueAsNumber*factors[units.value as keyof typeof factors]);
    rows.append(row); add.disabled = readers.size >= 3; sync();
  }
  for (const offset of current.offsetsMinutes) appendOffset(offset);
  timing.append(add); box.append(timing);
  const minimum = numeric('threshold',money(current.minRefundCents),0,1_000_000,0.01);
  if (kind === 'refund') box.append(field('minimum',minimum,t));
  const actionableOnly = check('actionable-only',current.actionableOnly);
  if (kind === 'file') box.append(field('actionableOnly',actionableOnly,t));
  const overlap = check('overlap-only',current.overlapLeadMinutes != null);
  const lead = numeric('overlap-lead',String(current.overlapLeadMinutes ?? 10),0,1440);
  if (kind === 'parking') {
    const leadField = field('overlapLead',lead,t);
    const sync = (): void => {
      leadField.hidden = !overlap.checked; lead.disabled = !overlap.checked; lead.required = overlap.checked;
      timing.hidden = timing.disabled = overlap.checked;
    };
    overlap.addEventListener('change',sync); box.append(field('overlapOnly',overlap,t),leadField); sync();
  }
  return {fieldset:box,read:()=>({
    mode:mode.value as ReminderMode,
    offsetsMinutes: kind==='parking' && overlap.checked ? current.offsetsMinutes : [...readers.values()].map(read=>read()),
    minRefundCents:kind==='refund'?cents(minimum):null, actionableOnly:kind==='file' && actionableOnly.checked,
    overlapLeadMinutes:kind==='parking' && overlap.checked ? lead.valueAsNumber : null,
  })};
}

function saveForm(form: HTMLFormElement, label: ReminderCopyKey, t: Translate, submit:()=>void, report:Report): void {
  const save = labelNode('button',label,t); save.type='submit'; save.className='primary'; form.append(save);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if (!form.reportValidity()) return;
    try { submit(); } catch(error) { report(error); }
  });
}
export function editRule(book:ReminderBook,kind:ReminderKind,t:Translate,stage:Stage,report:Report): HTMLFormElement {
  const form = element('form'), controls=ruleFields(kind,book.rules[kind],t);
  form.append(labelNode('h3',kind,t),controls.fieldset);
  saveForm(form,'saveRule',t,()=>stage(setReminderRule(book,kind,controls.read()),t(kind)),report);
  return form;
}
export function editHours(book:ReminderBook,t:Translate,stage:Stage,report:Report): HTMLFormElement {
  const form=element('form'),quiet=check('quiet',book.quiet!==null);
  const start=input('quiet-start','time',book.quiet?.start??'22:00'),end=input('quiet-end','time',book.quiet?.end??'07:00');
  const quietTimes=element('fieldset'); quietTimes.append(field('quietStart',start,t),field('quietEnd',end,t));
  const sync=():void=>{quietTimes.hidden=quietTimes.disabled=!quiet.checked;};
  quiet.addEventListener('change',sync); sync();
  const digest=input('digest-at','time',book.digestAt); digest.required=start.required=end.required=true;
  form.append(field('summaryAt',digest,t),field('quiet',quiet,t),quietTimes);
  saveForm(form,'saveHours',t,()=>stage(parseReminderBook({...book,quiet:quiet.checked?{start:start.value,end:end.value}:null,digestAt:digest.value}),t('quiet')),report);
  return form;
}
export function editCase(book:ReminderBook,kind:ReminderKind,existing:ReminderCase|null,timezone:string,t:Translate,stage:Stage,report:Report): HTMLFormElement {
  const form=element('form'); form.id='reminder-case-form';
  const title=input('title','text',existing?.title??''); title.required=true; title.maxLength=160;
  const due=input('deadline','datetime-local',existing ? localDateTime(existing.dueAt,timezone):''); due.required=true;
  const id=existing?.id??crypto.randomUUID();
  const amount=numeric('amount',money(existing?.amountCents??null),0,1_000_000,0.01),action=check('actionable',existing?.actionable??false);
  const busyCheck=check('busy',existing?.busy!=null);
  const from=input('appointment-start','datetime-local',existing?.busy?localDateTime(existing.busy.startAt,timezone):'');
  const until=input('appointment-end','datetime-local',existing?.busy?localDateTime(existing.busy.endAt,timezone):'');
  const chooseOverride=options('case-rule',['useDefault','override'] as const,existing?.override?'override':'useDefault',key=>key,t);
  const controls=ruleFields(kind,existing?.override??book.rules[kind],t);
  const syncRule=():void=>{controls.fieldset.hidden=controls.fieldset.disabled=chooseOverride.value!=='override';};
  chooseOverride.addEventListener('change',syncRule); syncRule();
  const quietException=check('quiet-exception',existing?.allowDuringQuiet??false);
  form.append(labelNode('h3',kind,t),field('title',title,t),field('deadline',due,t));
  if(kind==='refund') form.append(field('amount',amount,t));
  if(kind==='file') form.append(field('actionable',action,t));
  if(kind==='parking'){
    const period=element('fieldset'); from.required=until.required=true;
    period.append(field('appointmentStart',from,t),field('appointmentEnd',until,t));
    const sync=():void=>{period.hidden=period.disabled=!busyCheck.checked;};
    busyCheck.addEventListener('change',sync); sync(); form.append(field('comparison',busyCheck,t),period);
  }
  form.append(field('rules',chooseOverride,t),controls.fieldset,field('allowQuiet',quietException,t));
  const values=():ReminderCase=>({
    id,kind,title:title.value.trim(),dueAt:wallTimeToUtc(due.value,timezone),resolved:existing?.resolved??false,
    amountCents:kind==='refund'?cents(amount):null,actionable:kind==='file'&&action.checked,
    override:chooseOverride.value==='override'?controls.read():null, allowDuringQuiet:quietException.checked,
    busy:kind==='parking'&&busyCheck.checked?{startAt:wallTimeToUtc(from.value,timezone),endAt:wallTimeToUtc(until.value,timezone)}:null,
  });
  let preview:HTMLElement|null=null;
  form.addEventListener('input',()=>{preview?.remove();preview=null;});
  form.addEventListener('change',()=>{preview?.remove();preview=null;});
  form.append(button('preview',t,()=>{
    if(!form.reportValidity())return;
    try{
      const item=values(),candidate=upsertReminderCase(book,item);
      preview?.remove();preview=times(candidate,item,timezone,t);form.append(preview);
    }catch(error){report(error);}
  }));
  saveForm(form,'saveCase',t,()=>{
    const item=values();stage(upsertReminderCase(book,item),item.title);
  },report);
  return form;
}
