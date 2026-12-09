import { useBackStep } from "./app-back";
import { useEffect, useRef, useState } from "react";
import { capitalize, countdown, formatDate, longDate, monthLabel, shortDate } from "../lib/dates";
import { type Birthday, type Preferences, type upcomingDates } from "../lib/schedule";
import { Icon } from "./icon";
import { birthdayOccurrences, contractStatus, dateSearch } from "../lib/today";
import { Progress } from "./schedule-views";
import { DisclosureTitle } from "./disclosure-title";

type ImportantDate = ReturnType<typeof upcomingDates>[number];
type DateListProps = {
  today: string;
  showFavorite?: boolean;
  items: ImportantDate[];
  datePreferences: Preferences["dates"];
  onDate: (item: ImportantDate) => void;
};

const previewCount = 3;
const contractDate = (date: string) => formatDate(date, { day: "numeric", month: "short", year: "numeric" });

export function DatesView({ active = true, today, important, preferences, onDate, onBirthday }: {
  active?: boolean;
  today: string;
  important: ImportantDate[];
  preferences: Preferences;
  onDate: (item: ImportantDate) => void;
  onBirthday: (birthday?: Birthday) => void;
}) {
  const [showAllDates, setShowAllDates] = useState(false);
  const changedView = useRef(false);
  const overviewScroll = useRef(0);
  const directoryHeading = useRef<HTMLHeadingElement>(null);
  const allDatesButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!changedView.current) return;
    if (showAllDates) {
      directoryHeading.current?.closest("main")?.scrollTo({ top: 0, behavior: "instant" });
      directoryHeading.current?.focus({ preventScroll: true });
    } else {
      allDatesButton.current?.closest("main")?.scrollTo({ top: overviewScroll.current, behavior: "instant" });
      allDatesButton.current?.focus({ preventScroll: true });
    }
  }, [showAllDates]);

  useBackStep(active && showAllDates, () => changeView(false));
  function changeView(allDates: boolean) {
    if (allDates) overviewScroll.current = allDatesButton.current?.closest("main")?.scrollTop ?? 0;
    changedView.current = true;
    setShowAllDates(allDates);
  }

  if (showAllDates) return <>
    <div className="page-heading dates-directory-heading">
      <div className="time-page-heading"><button aria-label="Voltar para Datas" className="icon-button compact-back" type="button" onClick={() => changeView(false)}>
        <Icon name="left" size={18} />
      </button>
      <h1 ref={directoryHeading} tabIndex={-1}>Todas as datas</h1></div>
      <p className="muted">Próximas ocorrências, organizadas por mês.</p>
    </div>
    <DateDirectory today={today} items={important} datePreferences={preferences.dates} onDate={onDate} />
  </>;

  const favorites = important.filter(item => preferences.dates[item.title]?.favorite);
  const upcoming = important.filter(item => !preferences.dates[item.title]?.favorite);
  return <>
    <div className="page-heading routine-heading dates-heading"><h1 tabIndex={-1}>Datas</h1></div>
    <div className="dates-layout">
      <div className="dates-personal">
        <ContractOverview today={today} />
        {favorites.length > 0 && <section className="date-favorites" aria-labelledby="favorite-dates-title">
          <div className="dates-section-heading"><h2 id="favorite-dates-title"><Icon name="dates" size={19} /> Favoritas</h2></div>
          <ImportantDateList today={today} showFavorite={false} items={favorites.slice(0, previewCount)} datePreferences={preferences.dates} onDate={onDate} />
          {favorites.length > previewCount && <p className="muted">Mais {favorites.length - previewCount} em Todas as datas.</p>}
        </section>}
        <Birthdays today={today} birthdays={preferences.birthdays} onBirthday={onBirthday} />
      </div>
      <section className="upcoming-dates" aria-labelledby="upcoming-dates-title">
        <div className="dates-section-heading">
          <h2 id="upcoming-dates-title" tabIndex={-1}>Próximas datas</h2>
          {important.length > 0 && <button ref={allDatesButton} type="button" className="text-button" onClick={() => changeView(true)}>
            Ver todas <Icon name="right" size={15} />
          </button>}
        </div>
        {upcoming.length ? <MonthGroups today={today} items={upcoming.slice(0, 6)} datePreferences={preferences.dates} onDate={onDate} /> :
          <p className="dates-empty-message muted">{favorites.length ? "As próximas ocorrências estão em Favoritas." : "Nenhuma data importante por enquanto."}</p>}
      </section>
    </div>
  </>;
}

function ContractOverview({ today }: { today: string }) {
  const { days, elapsed, start, end, label } = contractStatus(today);
  return <section className="contract-overview" aria-labelledby="contract-title">
    <div className="contract-heading"><h2 id="contract-title"><Icon name="flag" size={18} /> Contrato de aprendizagem</h2><span>{label}</span></div>
    <div className="contract-track">
      <p className="contract-count"><strong>{days}</strong> <span>{days === 1 ? "dia corrido restante" : "dias corridos restantes"}</span></p>
      <Progress today={today} />
    </div>
    <details><DisclosureTitle>Detalhes do contrato</DisclosureTitle>
      <dl className="contract-dates">
        <div><dt>Início</dt><dd><time dateTime={start}>{contractDate(start)}</time></dd></div>
        <div><dt>Término</dt><dd><time dateTime={end}>{contractDate(end)}</time></dd></div>
        <div><dt>Tempo transcorrido</dt><dd>{elapsed}%</dd></div>
      </dl>
    </details>
  </section>;
}

function Birthdays({ today, birthdays, onBirthday }: {
  today: string; birthdays: Birthday[]; onBirthday: (birthday?: Birthday) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const entries = birthdayOccurrences(birthdays, today);
  const filtered = expanded ? entries.filter(({ birthday }) => dateSearch(birthday.name).includes(dateSearch(query))) : entries;
  return <section className="dates-birthdays" aria-labelledby="birthdays-title">
    <div className="dates-section-heading">
      <h2 id="birthdays-title">Aniversários</h2>
      <button type="button" className="text-button birthday-add" aria-haspopup="dialog" onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        onBirthday();
      }}>
        <Icon name="plus" size={17} /> Adicionar
      </button>
    </div>
    {entries.length ? <>
      {expanded && entries.length >= 8 && <label className="dates-search"><Icon name="search" size={18} /><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar aniversário" aria-label="Buscar aniversário" /></label>}
      <ul className="birthday-list" id="birthday-list" role="list">
        {filtered.slice(0, expanded ? filtered.length : previewCount).map(({ birthday, date, age }) => {
          return <li key={birthday.id} data-today={date === today || undefined}>
            <button type="button" className="birthday-row" aria-haspopup="dialog" onClick={event => {
              event.currentTarget.focus({ preventScroll: true });
              onBirthday(birthday);
            }}>
              <span className="birthday-gift"><Icon name="gift" size={19} /></span>
              <span className="dates-row-copy">
                <strong>{birthday.name}</strong>
                <span><time dateTime={date}>{shortDate(date)}</time>{age !== undefined && ` · ${age} ${age === 1 ? "ano" : "anos"}`}</span>
              </span>
              <span className="dates-countdown">{date === today ? "Hoje" : countdown(today, date)}</span>
              <Icon name="right" size={15} />
            </button>
          </li>;
        })}
      </ul>
      {!filtered.length && <p className="muted">Nenhum aniversário encontrado.</p>}
      {entries.length > previewCount && <button type="button" className="text-button birthday-more"
        aria-expanded={expanded} aria-controls="birthday-list" onClick={() => setExpanded(!expanded)}>
        {expanded ? "Mostrar menos" : `Ver todos os ${entries.length} aniversários`} <Icon name="down" size={16} className="disclosure-chevron" />
      </button>}
    </> : <div className="birthday-empty">
      <span className="birthday-gift"><Icon name="gift" size={21} /></span>
      <div><strong>Nenhum aniversário cadastrado</strong>
        <p>Adicione alguém para acompanhar a próxima data.</p></div>
    </div>}
  </section>;
}

function ImportantDateList({ today, items, datePreferences, onDate, showFavorite = true }: DateListProps) {
  return <ul className="important-dates-list" role="list">
    {items.map((item) => <li key={item.title}>
      <button type="button" className="important-date-row" aria-haspopup="dialog" onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        onDate(item);
      }}>
        <time className="important-day" dateTime={item.date}>
          <span className="sr-only">{longDate(item.date)}</span>
          <strong aria-hidden="true">{Number(item.date.slice(-2))}</strong>
          <span aria-hidden="true">{formatDate(item.date, { month: "short" }).replace(".", "")}</span>
        </time>
        <span className="important-name">{item.title}
          {showFavorite && datePreferences[item.title]?.favorite && <span className="important-favorite">
            <Icon name="dates" size={15} /><span className="sr-only">Favorita</span>
          </span>}
        </span>
        <span className="dates-countdown">{countdown(today, item.date)}</span>
        <Icon name="right" size={15} />
      </button>
    </li>)}
  </ul>;
}

function DateDirectory({ today, items, datePreferences, onDate }: DateListProps) {
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState(false);
  const matches = items.filter(item => (!favorites || datePreferences[item.title]?.favorite) &&
    dateSearch(item.title + " " + monthLabel(item.date)).includes(dateSearch(query)));
  return <div className="dates-directory">
    <div className="dates-directory-controls">
      <label className="dates-search"><Icon name="search" size={18} />
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar por nome ou mês" aria-label="Buscar por nome ou mês" />
      </label>
      <button className="secondary-button" type="button" aria-pressed={favorites} onClick={() => setFavorites(!favorites)}><Icon name="dates" size={16} /> Favoritas</button>
    </div>
    <p className="sr-only" role="status">{matches.length} resultados</p>
    {matches.length ? <MonthGroups today={today} items={matches} datePreferences={datePreferences} onDate={onDate} /> :
      <p className="muted">Nenhuma data encontrada.</p>}
  </div>;
}

function MonthGroups({ today, items, datePreferences, onDate }: DateListProps) {
  const groups = new Map<string, ImportantDate[]>();
  for (const item of items) {
    const month = item.date.slice(0, 7);
    const group = groups.get(month);
    if (group) group.push(item);
    else groups.set(month, [item]);
  }

  return <div className="dates-months">
    {[...groups].map(([month, dates]) => <section className="dates-month" key={month} aria-labelledby={`dates-${month}`}>
      <h2 id={`dates-${month}`}>{capitalize(monthLabel(dates[0].date))}</h2>
      <ImportantDateList today={today} items={dates} datePreferences={datePreferences} onDate={onDate} />
    </section>)}
  </div>;
}
