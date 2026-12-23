#!/bin/bash
# Every tree from every side, then the grass: about 25 minutes on two cores. Blender may crash as it closes; the pictures are saved by then.
cd "$(dirname "$0")"; T_DIR=../../../.cache/places/shared/trees; mkdir -p $T_DIR; export T=2
for s in "jacaranda_tree jac" "palm palm" "tree_small_02 small" "island_tree_01 isl" "searsia_lucida shr searsia_lucida_a"; do set -- $s
  python bake.py $1 512 40 8 5 b_$2_low $3 > $T_DIR/log_$2 2>&1; python bake.py $1 320 40 8 35,70 b_$2_hi $3 >> $T_DIR/log_$2 2>&1; echo "$2 done"
done
python grass.py > $T_DIR/log_grass 2>&1; echo "grass done"
