import { useState } from 'react';
import PlayerCard from './Components/PlayerCard';
import { playerOwnership } from './lib/rosterInfo.js';

/**
 * The player card for a list: `openPlayer(id)` for its rows, and `playerCard`
 * to render once anywhere in the panel. An id the player database does not
 * know opens nothing.
 */
export function usePlayerCard({ leagueID, playerInfo, rosterInfo, myDisplayName }) {
    const [playerId, setPlayerId] = useState(null);
    const player = playerId ? playerInfo?.[playerId] : null;

    const playerCard = player ? (
        <PlayerCard
            player={player}
            leagueID={leagueID}
            ownership={playerOwnership({ rosterInfo, playerId, myDisplayName })}
            onClose={() => setPlayerId(null)}
        />
    ) : null;

    return { openPlayer: setPlayerId, playerCard };
}
