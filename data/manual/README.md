# Manual, human-checked readings

Drop CSV files here to confirm or correct rows the parsers flagged. They always win over
parsed rows with the same station, month and source. Columns:

    station_id,month,do,do_flag,ph,bod,cod,cond,fc,tc,source_id,source_url,verified_by,note

`month` is YYYY-MM. Leave a cell empty if the PDF does not show a value. Optional `*_flag` columns (such as `do_flag`, `tc_flag`) accept qualifiers like `BDL`, `NIL`, `lt`, `gt`, `star`. Run `yamuna review` to list what needs checking.
