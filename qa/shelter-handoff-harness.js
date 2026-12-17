const assert = require('node:assert/strict');
const server = require('../api/_lib/squad-session');

async function finishShelterHandoffs(room, required){
  const current = await server.readSession(room.code);
  const snapshot = await server.buildSnapshot(current, current.hostId);
  assert(snapshot.shelter, 'the rescue stage has a walk-in shelter');
  const handoffs = snapshot.civilians.filter(civilian=>civilian.shelterHandoff);
  assert.equal(handoffs.length, required);
  assert(snapshot.securedCivilianIds.length < required, 'delivery does not complete the final handoff instantly');
  const lastReceipt = Math.max(...handoffs.map(civilian=>civilian.shelterHandoff.at+civilian.shelterHandoff.duration));
  const realNow=Date.now;
  Date.now=()=>current.startedAt+lastReceipt+1;
  try{
    for(const player of snapshot.players){
      await server.updateOwnPresence(current,{id:player.userId,first_name:player.name},{});
    }
    return await server.buildSnapshot(await server.readSession(room.code),current.hostId);
  }finally{Date.now=realNow;}
}

module.exports = {finishShelterHandoffs};
