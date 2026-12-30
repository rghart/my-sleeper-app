// A buy or sell flag beside a player's name, in the injury badge's idiom: two
// or three letters in mono, coloured, no fill. Renders nothing for a player
// without a flag, which is most of them.
//
// Green and amber are the app's own "live" and "warn" inks rather than the
// position colours, and the word carries the meaning without either.
const FLAGS = {
    buy: { text: 'BUY', name: 'Buy low', tone: 'text-live' },
    sell: { text: 'SELL', name: 'Sell high', tone: 'text-warn' },
};

const SignalTag = ({ flag }) => {
    const shown = FLAGS[flag];
    if (!shown) return null;

    return (
        <span
            title={shown.name}
            className={`shrink-0 font-mono text-[9px] font-semibold tracking-[.1em] ${shown.tone}`}
        >
            {shown.text}
        </span>
    );
};

export default SignalTag;
