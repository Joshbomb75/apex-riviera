// Use the caller's normal input path. Only unfinished sessions should prompt.
// Back, benchmark cancellation and completed results must still go directly.
import assert from 'node:assert/strict'

export async function leaveFromPause(page,click,label){
  const destination=label==='Leave race'?'Race setup':label
  const confirm='Leave for '+destination
  const prompt=async()=>{
    await click(label)
    const choices=page.locator('#panel.leaveRace #choices button')
    assert.deepEqual(await choices.allTextContents(),['Stay',confirm],label)
    assert.ok(await choices.first().evaluate(b=>b.classList.contains('active')),'Stay must be selected')
  }
  await prompt()
  await click('Stay')
  const selected=page.locator('#panel:is(.pause,.skyPause) #choices button.active')
  assert.deepEqual(await selected.allTextContents(),[label],'Stay returns to the paused selection')
  await prompt()
  await click(confirm)
}
