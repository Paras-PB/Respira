import { useState } from 'react';
import { AudioLines, ChartNoAxesCombined, ClipboardCheck, Ellipsis, FileText, HeartPulse, LayoutGrid, Moon, Settings2, Sun, Wind } from 'lucide-react';
import type { NavTab } from '../types';

export const routes = [
  ['summary','Dashboard',LayoutGrid], ['tracker','Live tracker',AudioLines],
  ['checkin','Check-in',ClipboardCheck], ['trends','Trends & history',ChartNoAxesCombined],
  ['vitals','Chest scan',HeartPulse], ['report','Doctor Brief',FileText],
  ['profile','Settings',Settings2],
] as const;

type Props = {active: NavTab; go:(tab:NavTab)=>void; dark:boolean; toggle:()=>void};
export function Sidebar({active,go,dark,toggle}:Props) {
  const [more,open] = useState(false);
  const links = routes.map(([id,title,Icon],i)=>
    <button key={id} className={'nav-link nav-'+id} aria-label={title} title={title}
      aria-current={active===id?'page':undefined} onClick={()=>{open(false); go(id)}}>
      <Icon/><span>{['Home','Track','Check-in','Trends'][i] ?? title}</span>
    </button>);
  const theme = <button className="nav-link" title="Change theme" aria-label="Change theme" onClick={toggle}>
    {dark?<Sun/>:<Moon/>}<span>{dark?'Light':'Dark'} mode</span></button>;
  return <>
    <nav className="rail" aria-label="Navigation"><div className="mark" title="Respira"><Wind/></div>
      {links.slice(0,6)}<div className="spacer"/>{theme}{links[6]}</nav>
    <nav className="dock" aria-label="Mobile navigation">{links.slice(0,4)}
      <button className="nav-link" aria-expanded={more} onClick={()=>open(!more)}><Ellipsis/><span>More</span></button>
      {more && <div className="extras">{links.slice(4)}{theme}</div>}</nav>
  </>;
}
