const byId = id => document.getElementById(id)
function render(row) {
  const {reference_ms:a, optimized_ms:b} = row
  for (const button of document.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(Number(button.value) === row.seals))
  }
  byId('saving').textContent = (100*(a-b)/a).toFixed(1)+'%'
  byId('delta').textContent = (a-b).toFixed(2)+' ms'
  byId('disk').textContent = (row.archive_bytes/1024)+' KiB'
  byId('old').textContent = a.toFixed(3)+' ms'
  byId('now').textContent = b.toFixed(3)+' ms'
  byId('bar').setAttribute('width', 620*b/a)
  const body = document.querySelector('tbody')
  body.replaceChildren()
  row.samples.reference.forEach((value,i)=>{
    const tr = body.insertRow()
    for (const text of [i+1,value.toFixed(3),row.samples.optimized[i].toFixed(3)]) {
      tr.insertCell().textContent = text
    }
  })
}
byId('env').textContent = samples.system+' · Python '+samples.python+' · SQLite。两种方法交替执行，各预热一次。'
for (const row of samples.rows) {
  const b = document.createElement('button')
  b.value = row.seals
  b.textContent = row.seals+' 段'
  b.onclick = ()=>render(row)
  byId('sizes').append(b)
}
render(samples.rows.at(-1))