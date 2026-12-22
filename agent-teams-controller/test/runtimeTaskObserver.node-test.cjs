'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createRuntimeTaskObserver } = require('../src/runtimeTaskObserver.js');

const actor = {kind:'machine', teamName:'team-a', scopes:['read'], humanOnlyOperations:false};
const ref = { runId:'fixture-run', taskId:'task-1' };
test('native task progress and document references are correlated, slim, and repeatable', async () => {
  let task = {id:'task-1', status:'in_progress', description:'hidden'};
  const web = {getActor:async()=>actor, getTask:async(team,id)=>{
    assert.deepEqual([team,id],['team-a','task-1']);return task;
  }};
  const fixture = createRuntimeTaskObserver({web,teamId:'team-a'});
  assert.equal((await fixture.observe(ref))[0].type,'progress');
  task = {...task,status:'completed',attachments:[{id:'attachment-a', filename:'hidden', filePath:'/private'}]};
  const events = await fixture.observe(ref);
  assert.deepEqual(events,await fixture.observe(ref));
  assert.deepEqual(events.map(({type})=>type),['board-completion','artifact-reference']);
  assert.equal(events[1].artifactId,'attachment-a');
  assert.doesNotMatch(JSON.stringify(events),/hidden|private/);
});
test('wrong-team and elevated machine credentials cannot read tasks', async () => {
  for(const changed of [{teamName:'other'},{scopes:['read','work']},{kind:'session'},{humanOnlyOperations:true}]){
    const web={getActor:async()=>({...actor,...changed}),getTask:async()=>assert.fail('task should not be read')};
    await assert.rejects(createRuntimeTaskObserver({web,teamId:'team-a'}).observe(ref),/read-only machine token/);
  }
});
test('malformed snapshots fail closed',async()=>{
  const web={getActor:async()=>actor,getTask:async()=>({id:'other',status:'completed'})};
  await assert.rejects(createRuntimeTaskObserver({web,teamId:'team-a'}).observe(ref),/Invalid task snapshot/);
});
