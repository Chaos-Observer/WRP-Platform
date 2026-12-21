"""Local operator projection. Never expose the certificate or pending snapshot."""


def handoff_view(journal):
    cursor, pending = journal.status()
    return dict(schema='wrp.fs1.handoff/1', config=cursor.config.hex(),
                completed=str(cursor.start), status='PENDING' if pending else 'IDLE')
