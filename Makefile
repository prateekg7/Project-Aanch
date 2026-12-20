# SAM uses the repository as CodeUri so Python keeps the backend package name.
build-ApiFunction build-WorkflowTask build-StreamFunction build-ScheduledFunction build-JudgeFunction:
	mkdir -p "$(ARTIFACTS_DIR)/backend"
	cp backend/*.py "$(ARTIFACTS_DIR)/backend/"
	cp -R backend/config "$(ARTIFACTS_DIR)/backend/"
