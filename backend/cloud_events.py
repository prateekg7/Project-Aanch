"""Cloud entry points. Only opaque area and outbox identifiers travel through Step Functions."""
import hashlib
import json
import os
from functools import lru_cache

import boto3
from boto3.dynamodb.types import TypeDeserializer


@lru_cache(maxsize=None)
def client(name):
    return boto3.client(name)


def log(operation, **fields):
    print(json.dumps({"operation": operation, **fields}))


def invoke(area_id, path, body):
    from backend.service import invoke as service_invoke
    return service_invoke(area_id, path, body, role="SYSTEM", user="system")


def topic_name(prefix, area_id, audience, subject=""):
    if audience not in {"santa", "runner", "coordinator"} or bool(subject) != (audience == "santa"):
        raise ValueError("Santa notifications require an individual subject")
    scope = json.dumps([area_id, audience, subject], separators=(",", ":")).encode()
    return prefix + "-" + hashlib.sha256(scope).hexdigest()[:32]


def publish(area_id, audience, message, subject=""):
    sns = client("sns")
    name = topic_name(os.environ["TOPIC_PREFIX"], area_id, audience, subject)
    topic = sns.create_topic(Name=name)["TopicArn"]
    sns.publish(TopicArn=topic, Message=message)


def outbox_entry(area_id, event_id):
    key = {"PK": {"S": f"AREA#{area_id}#outbox"}, "SK": {"S": event_id}}
    result = client("dynamodb").get_item(
        TableName=os.environ["TABLE_NAME"], Key=key, ConsistentRead=True)
    return TypeDeserializer().deserialize(result["Item"]["data"])


def workflow(event, context):
    from backend.service import transaction
    result = perform(event)
    def trace(s, now):
        entry = s['outbox'][event['event_id']]
        steps = entry.setdefault('steps', {})
        steps.setdefault(event['operation'], now)
    transaction(event['area_id'],trace)
    return result


def perform(event):
    area, key, op = event["area_id"], event["event_id"], event["operation"]
    log("workflow", area=area, action=op)
    if op == "receipt":
        entry = outbox_entry(area, key)
        if entry["type"] != "RECEIPT":
            raise ValueError("Receipt event required")
        publish(area, "santa", entry["message"], entry["santa_id"])
    elif op in {"standby", "notify_standby"}:
        matched = invoke(area, "/internal/standby", {"event_id": key})
        if op == "notify_standby" and matched["matched"]:
            publish(area, "santa", "Your standby relief kit is ready to review in your private assignment.",
                    matched["santa_id"])
        return {"matched": matched["matched"]}
    elif op in {"expire", "reserve"}:
        result = invoke(area, "/internal/" + op, {"event_id": key})
        return {"reserved": result["reserved"]} if op == "reserve" else {}
    elif op == "notify_runner":
        publish(area, "runner", "A relief kit is reserved at an area hub. Check dispatch and the current fog policy.")
    elif op == "notify_coordinator":
        publish(area, "coordinator", "A relief kit needs manual allocation. Review your area in the War Room.")
    else:
        raise ValueError("Unknown workflow operation")
    return {}


def process_change(record):
    change = record["dynamodb"]
    prefix, sep, rest = change["Keys"]["PK"]["S"].partition("#")
    area, _, collection = rest.partition("#")
    if prefix != "AREA" or not sep or not area:
        return
    action = record["eventName"]
    if collection == "_meta" and "journal" in change.get("NewImage", {}) and "journal" not in change.get("OldImage", {}):
        from backend.service import store
        store().stable_head(area)
    elif collection == "timers" and action == "REMOVE":
        invoke(area, "/internal/sweep", {})
    elif collection == "pins" and action == "INSERT":
        pin = TypeDeserializer().deserialize(change["NewImage"]["data"])
        invoke(area, "/internal/promote", {"cell_id": pin["cell_id"]})
    elif collection == "outbox" and action == "INSERT":
        entry = TypeDeserializer().deserialize(change["NewImage"]["data"])
        if entry["type"] not in {"RECOVERY", "RECEIPT"}:
            return
        from backend.service import store
        store().stable_head(area)
        payload = {"area_id": area, "event_id": change["Keys"]["SK"]["S"], "kind": entry["type"]}
        document = json.dumps(payload, sort_keys=True, separators=(",", ":"))
        sfn = client("stepfunctions")
        try:
            sfn.start_execution(stateMachineArn=os.environ["WORKFLOW_ARN"],
                                name=hashlib.sha256(document.encode()).hexdigest(), input=document)
        except sfn.exceptions.ExecutionAlreadyExists:
            # A closed Standard execution with this immutable event key is already recorded.
            pass


def stream(event, context):
    log("stream", count=len(event["Records"]))
    for record in event["Records"]:
        try:
            process_change(record)
        except Exception as error:
            log("stream_retry", error=type(error).__name__)
            return {"batchItemFailures": [{"itemIdentifier": record["dynamodb"]["SequenceNumber"]}]}
    return {"batchItemFailures": []}


def scheduled(event, context):
    from backend.service import list_areas
    from backend.cloud_telemetry import telemetry
    target = None
    if event.get("source") == "sheetlahar.dispatch":
        action, target = "telemetry", event["detail"]["area_id"]
    else:
        action = event["action"]
    if action == "national":
        from backend.watch import refresh_watch
        from backend.service import store
        return refresh_watch(store(), list_areas())
    if action not in {"sweep", "telemetry"}:
        raise ValueError("Unknown schedule")
    areas = list_areas()
    if target is None and os.getenv("TABLE_NAME"):
        from backend.service import store
        enabled = store().scheduled_ids([a["id"] for a in areas if a.get("live")], action)
        areas = [a for a in areas if not a.get("live") or a["id"] in enabled]
    failures = []
    for area in areas:
        if target is not None and area["id"] != target:
            continue
        try:
            body = {}
            if action == "telemetry" and not area.get("live"):
                state = invoke(area["id"], "/warroom/state", {})
                body = telemetry(area, state["settings"]["threshold_m"])
            invoke(area["id"], "/internal/" + action, body)
            if action == "telemetry" and area.get("live"):
                from backend.alerts import fog_notice
                fog_notice(area["id"], publish)
            log(action, area=area["id"], source=body.get("source"))
        except Exception as error:
            failures.append(area["id"])
            log("schedule_failure", area=area["id"], error=type(error).__name__)
    if failures:
        raise RuntimeError("Area job failed for " + ", ".join(failures))
