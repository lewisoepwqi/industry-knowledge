"""Three fresh processes: request review, approve, inspect persisted state."""
import json
import sqlite3
import subprocess
import sys
import tempfile
from typing import TypedDict
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.graph import START, END, StateGraph
from langgraph.types import Command, interrupt

class State(TypedDict):
    approved: bool

def worker(directory, phase):
    db = sqlite3.connect(directory + "/effects.sqlite")
    db.execute("create table if not exists attempts (receipt text)")
    db.execute("create table if not exists effects (receipt text primary key)")
    def review(state):
        with db:
            db.execute("insert into attempts values ('r1')")
            db.execute("insert or ignore into effects values ('r1')")
        return {"approved": interrupt("review-r1")}
    flow = StateGraph(State)
    flow.add_node("review", review)
    flow.add_edge(START, "review")
    flow.add_edge("review", END)
    config = {"configurable": {"thread_id": "r1"}}
    with SqliteSaver.from_conn_string(directory + "/checkpoints.sqlite") as saver:
        graph = flow.compile(checkpointer=saver)
        if phase == "start":
            graph.invoke({"approved": False}, config)
        if phase == "resume":
            graph.invoke(Command(resume=True), config)
        snapshot = graph.get_state(config)
        print(json.dumps(dict(phase=phase, next=snapshot.next, state=snapshot.values,
            attempts=db.execute("select count(*) from attempts").fetchone()[0],
            effects=db.execute("select count(*) from effects").fetchone()[0])))
    db.close()

if len(sys.argv) == 3:
    worker(*sys.argv[1:])
else:
    with tempfile.TemporaryDirectory() as directory:
        for phase in ["start", "resume", "inspect"]:
            subprocess.run([sys.executable, __file__, directory, phase], check=True)
